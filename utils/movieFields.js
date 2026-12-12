function parseGenres(raw) {
    if (Array.isArray(raw)) {
        return raw.map((g) => String(g).trim()).filter(Boolean);
    }
    if (typeof raw === "string") {
        return raw.split(",").map((g) => g.trim()).filter(Boolean);
    }
    return [];
}

function parseOptionalNumber(val, label, min, max) {
    if (val === undefined || val === null || val === "") return undefined;
    const num = Number(val);
    if (!Number.isFinite(num)) {
        throw new Error(`${label} must be a valid number.`);
    }
    if (min !== undefined && num < min) {
        throw new Error(`${label} must be at least ${min}.`);
    }
    if (max !== undefined && num > max) {
        throw new Error(`${label} must be at most ${max}.`);
    }
    return num;
}

/**
 * Validate and normalize movie metadata fields from a request payload.
 */
function buildMoviePayload(body = {}) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) {
        throw new Error("Movie title is required.");
    }

    const releaseYear = parseOptionalNumber(body.release_year, "Release year", 1888, 2100);
    const runtime = parseOptionalNumber(body.runtime, "Runtime", 1, 1500);
    const voteAverage = parseOptionalNumber(body.vote_average, "Rating", 0, 10);

    const payload = {
        title,
        director: typeof body.director === "string" ? body.director.trim() : "",
        genres: parseGenres(body.genres),
        overview: typeof body.overview === "string" ? body.overview.trim() : "",
        poster_url: typeof body.poster_url === "string" ? body.poster_url.trim() : ""
    };

    if (releaseYear !== undefined) payload.release_year = Math.round(releaseYear);
    if (runtime !== undefined) payload.runtime = Math.round(runtime);
    if (voteAverage !== undefined) payload.vote_average = voteAverage;

    return payload;
}

module.exports = {
    parseGenres,
    parseOptionalNumber,
    buildMoviePayload
};
