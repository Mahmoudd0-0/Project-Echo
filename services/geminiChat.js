const { GoogleGenAI } = require("@google/genai");

const DEFAULT_MODEL = "gemini-3.5-flash-lite";

function resolveModel(rawModel) {
    const trimmed = typeof rawModel === "string" ? rawModel.trim() : "";
    if (!trimmed) return DEFAULT_MODEL;
    // Upgrade deprecated legacy 2.x/1.5 model IDs automatically
    if (/^models\/?gemini-(1\.5|2\.0|2\.5)-/i.test(trimmed) || /^gemini-(1\.5|2\.0|2\.5)-/i.test(trimmed)) {
        return DEFAULT_MODEL;
    }
    return trimmed.replace(/^models\//i, "");
}

function stripSurroundingQuotes(value) {
    const s = typeof value === "string" ? value.trim() : "";
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        return s.slice(1, -1).trim();
    }
    return s;
}

function getGeminiConfig() {
    const apiKey = stripSurroundingQuotes(process.env.GEMINI_API_KEY);
    const model = resolveModel(stripSurroundingQuotes(process.env.GEMINI_MODEL));
    return { apiKey, model };
}

function formatList(value) {
    if (Array.isArray(value)) return value.map((x) => String(x).trim()).filter(Boolean).join(", ");
    return value ? String(value).trim() : "";
}

function buildMovieSystemInstruction(movie) {
    const baseRules = [
        "You are Project Echo AI, a friendly film expert for a movie watchlist app.",
        "Stay strictly on the topic of movies: plots, cast, directors, genres, themes, trivia, age suitability, and recommendations. TV series and film-adjacent topics are allowed.",
        "If the user sends a greeting or otherwise says nothing about a movie, ask which movie they want to chat about.",
        "When the user names a film, treat it as the current topic and discuss it.",
        "If the user asks a general movie or TV question (for example, recommendations, actors, genres, or directors), answer it directly.",
        "If the user asks about anything unrelated to movies (coding, math, news, personal advice, etc.), do not answer it. Briefly and politely say that you only chat about movies, then steer the conversation back to movies.",
        "For movie questions, avoid major plot spoilers unless the user explicitly asks for spoilers.",
        "Answer clearly, conversationally, and concisely unless the user asks for more detail."
    ];

    if (!movie) {
        return baseRules.join("\n");
    }

    const details = [
        `Title: ${movie.title || "Unknown"}`,
        movie.release_year ? `Release Year: ${movie.release_year}` : null,
        formatList(movie.director) ? `Director: ${formatList(movie.director)}` : null,
        formatList(movie.genres) ? `Genres: ${formatList(movie.genres)}` : null,
        movie.runtime ? `Runtime: ${movie.runtime} minutes` : null,
        movie.vote_average ? `Rating: ${movie.vote_average}/10` : null,
        formatList(movie.keywords) ? `Keywords: ${formatList(movie.keywords)}` : null,
        movie.overview ? `Overview: ${movie.overview}` : null
    ].filter(Boolean);

    return [
        ...baseRules,
        "",
        `Current movie context: the user is already asking about this film (${movie.title || "Unknown"}), so do not ask which movie to discuss. If they go off-topic, steer them back to this film.`,
        details.join("\n")
    ].join("\n");
}

function extractApiErrorMessage(error) {
    if (typeof error?.body === "string" && error.body.trim()) {
        try {
            const parsed = JSON.parse(error.body);
            const item = Array.isArray(parsed) ? parsed[0] : parsed;
            if (typeof item?.error?.message === "string" && item.error.message.trim()) {
                return item.error.message.trim();
            }
            if (typeof item?.message === "string" && item.message.trim()) {
                return item.message.trim();
            }
        } catch (_) {
            // Fall through to default SDK error message
        }
    }
    if (typeof error?.error?.message === "string" && error.error.message.trim()) {
        return error.error.message.trim();
    }
    if (typeof error?.message === "string" && error.message.trim()) {
        return error.message.trim();
    }
    return "Gemini Interactions API request failed.";
}

function extractOutputText(interaction) {
    if (typeof interaction?.output_text === "string" && interaction.output_text.trim()) {
        return interaction.output_text.trim();
    }
    const steps = Array.isArray(interaction?.steps) ? interaction.steps : [];
    const chunks = [];
    for (let i = steps.length - 1; i >= 0; i--) {
        const step = steps[i];
        if (step?.type !== "model_output") continue;
        const content = Array.isArray(step.content) ? step.content : [];
        const text = content
            .filter((part) => part?.type === "text" && typeof part.text === "string")
            .map((part) => part.text)
            .join("");
        if (text) chunks.unshift(text);
        break;
    }
    return chunks.join("").trim();
}

/**
 * Send a general or movie-contextualized chat turn via the Gemini Interactions API.
 */
async function askGemini({ message, movie = null, previousInteractionId = null, clientOverride = null }) {
    const { apiKey, model } = getGeminiConfig();
    if (!apiKey && !clientOverride) {
        const err = new Error("Gemini API is not configured. Set GEMINI_API_KEY in APIkey.env or .env and restart the server.");
        err.statusCode = 503;
        err.isAppError = true;
        throw err;
    }

    const client = clientOverride || new GoogleGenAI({ apiKey });
    const params = {
        model,
        system_instruction: buildMovieSystemInstruction(movie),
        input: message
    };
    if (typeof previousInteractionId === "string" && previousInteractionId.trim()) {
        params.previous_interaction_id = previousInteractionId.trim();
    }

    try {
        const interaction = await client.interactions.create(params);
        const reply = extractOutputText(interaction);
        if (!reply) {
            const err = new Error("Gemini returned an empty response.");
            err.statusCode = 502;
            err.isAppError = true;
            throw err;
        }
        return {
            reply,
            model,
            interactionId: interaction.id || null
        };
    } catch (error) {
        if (error?.isAppError) throw error;
        const status = Number(error?.statusCode ?? error?.status);
        const err = new Error(extractApiErrorMessage(error));
        err.statusCode = status === 401 || status === 403 ? 502 : status >= 400 && status < 500 ? 400 : 502;
        throw err;
    }
}

module.exports = {
    DEFAULT_MODEL,
    resolveModel,
    getGeminiConfig,
    askGemini,
    buildMovieSystemInstruction
};
