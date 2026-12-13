const DEFAULT_TMDB_API_KEY = "d9d9beb1ff025c1884681a606776f99a";
const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_POSTER_BASE = "https://image.tmdb.org/t/p/w500";
const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX = 200;

const cache = new Map();

function stripSurroundingQuotes(value) {
    const s = typeof value === "string" ? value.trim() : "";
    if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
        return s.slice(1, -1).trim();
    }
    return s;
}

function getTmdbApiKey() {
    const configured = stripSurroundingQuotes(process.env.TMDB_API_KEY);
    return configured || DEFAULT_TMDB_API_KEY;
}

function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL_MS) {
        cache.delete(key);
        return null;
    }
    return hit.value;
}

function cacheSet(key, value) {
    if (cache.size >= CACHE_MAX) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
    }
    cache.set(key, { at: Date.now(), value });
}

function parseReleaseYear(releaseDate) {
    const match = /^(\d{4})/.exec(String(releaseDate || ""));
    if (!match) return null;
    const year = Number(match[1]);
    return Number.isFinite(year) && year >= 1888 && year <= 2100 ? year : null;
}

function parseRating(voteAverage, voteCount) {
    if (!Number.isFinite(voteAverage) || voteAverage < 0 || voteAverage > 10) return null;
    if (voteAverage === 0 && !voteCount) return null;
    return Math.round(voteAverage * 10) / 10;
}

function parseRuntime(runtime) {
    if (!Number.isFinite(runtime) || runtime < 1 || runtime > 1500) return null;
    return Math.round(runtime);
}

function formatPosterUrl(posterPath) {
    if (typeof posterPath !== "string" || !posterPath.trim()) return "";
    const clean = posterPath.trim();
    if (/^https?:\/\//i.test(clean)) return clean;
    return TMDB_POSTER_BASE + (clean.startsWith("/") ? clean : "/" + clean);
}

function extractDirectors(credits) {
    const crew = Array.isArray(credits?.crew) ? credits.crew : [];
    const seen = new Set();
    const directors = [];
    for (const member of crew) {
        if (member?.job !== "Director" || typeof member.name !== "string") continue;
        const name = member.name.trim();
        if (!name || seen.has(name)) continue;
        seen.add(name);
        directors.push(name);
    }
    return directors.join(", ");
}

function mapSummary(movie) {
    return {
        tmdbId: movie.id,
        title: typeof movie.title === "string" ? movie.title.trim() : "",
        release_year: parseReleaseYear(movie.release_date),
        vote_average: parseRating(movie.vote_average, movie.vote_count),
        poster_url: formatPosterUrl(movie.poster_path),
        overview: typeof movie.overview === "string" ? movie.overview.trim() : ""
    };
}

function mapDetails(movie) {
    const genres = Array.isArray(movie.genres)
        ? movie.genres.map((g) => (typeof g?.name === "string" ? g.name.trim() : "")).filter(Boolean)
        : [];
    return {
        tmdbId: movie.id,
        title: typeof movie.title === "string" ? movie.title.trim() : "",
        director: extractDirectors(movie.credits),
        release_year: parseReleaseYear(movie.release_date),
        runtime: parseRuntime(movie.runtime),
        vote_average: parseRating(movie.vote_average, movie.vote_count),
        genres,
        poster_url: formatPosterUrl(movie.poster_path),
        overview: typeof movie.overview === "string" ? movie.overview.trim() : ""
    };
}

async function tmdbFetch(endpointPath, params = {}) {
    const url = new URL(TMDB_BASE_URL + endpointPath);
    url.searchParams.set("api_key", getTmdbApiKey());
    url.searchParams.set("language", "en-US");
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== "") {
            url.searchParams.set(key, String(value));
        }
    }

    const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
    const data = await res.json().catch(() => null);

    if (!res.ok) {
        const err = new Error(data?.status_message || `TMDB request failed (HTTP ${res.status}).`);
        err.statusCode = res.status === 404 ? 404 : (res.status === 401 ? 502 : 502);
        throw err;
    }
    return data;
}

function splitTitleAndYear(rawQuery) {
    const trimmed = String(rawQuery || "").trim();
    const match = /^(.*?)(?:\s+|\s*\()((?:18|19|20)\d{2})\)?$/.exec(trimmed);
    if (!match) return { query: trimmed, year: null };
    const titlePart = match[1].trim();
    const year = Number(match[2]);
    if (titlePart.length >= 2 && year >= 1888 && year <= 2100) {
        return { query: titlePart, year };
    }
    return { query: trimmed, year: null };
}

async function getMovieDetails(tmdbId) {
    const numericId = Number(tmdbId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
        const err = new Error("Invalid TMDB movie ID.");
        err.statusCode = 400;
        throw err;
    }

    const cacheKey = `movie:${numericId}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const data = await tmdbFetch(`/movie/${numericId}`, { append_to_response: "credits" });
    const details = mapDetails(data);
    cacheSet(cacheKey, details);
    return details;
}

async function searchMovies(rawQuery) {
    const normalized = typeof rawQuery === "string" ? rawQuery.trim() : "";
    if (!normalized) {
        const err = new Error("A movie title query is required.");
        err.statusCode = 400;
        throw err;
    }

    const cacheKey = `search:${normalized.toLowerCase()}`;
    const cached = cacheGet(cacheKey);
    if (cached) return cached;

    const { query, year } = splitTitleAndYear(normalized);
    let data = await tmdbFetch("/search/movie", {
        query,
        year,
        include_adult: "false",
        page: 1
    });

    if (year && (!Array.isArray(data?.results) || data.results.length === 0)) {
        data = await tmdbFetch("/search/movie", {
            query: normalized,
            include_adult: "false",
            page: 1
        });
    }

    const rawResults = Array.isArray(data?.results) ? data.results : [];
    const topMatches = rawResults
        .filter((item) => item && Number.isInteger(item.id) && typeof item.title === "string" && item.title.trim())
        .slice(0, 3);

    const results = await Promise.all(
        topMatches.map(async (item) => {
            try {
                return await getMovieDetails(item.id);
            } catch (_) {
                return {
                    ...mapSummary(item),
                    director: "",
                    runtime: null,
                    genres: []
                };
            }
        })
    );

    const payload = {
        query: normalized,
        results,
        details: results[0] || null
    };
    cacheSet(cacheKey, payload);
    return payload;
}

module.exports = {
    searchMovies,
    getMovieDetails
};
