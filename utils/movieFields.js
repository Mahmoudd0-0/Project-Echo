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

/**
 * Validate only the metadata fields present in an admin edit payload.
 * Leaving a numeric field blank keeps its current value.
 */
function buildMoviePatch(body = {}) {
    const patch = {};

    if (body.title !== undefined) {
        const title = typeof body.title === "string" ? body.title.trim() : "";
        if (!title) {
            throw new Error("Movie title is required.");
        }
        patch.title = title;
    }
    if (body.director !== undefined) {
        patch.director = body.director == null ? "" : String(body.director).trim();
    }
    if (body.genres !== undefined) {
        patch.genres = parseGenres(body.genres);
    }
    if (body.overview !== undefined) {
        patch.overview = body.overview == null ? "" : String(body.overview).trim();
    }
    if (body.poster_url !== undefined) {
        patch.poster_url = body.poster_url == null ? "" : String(body.poster_url).trim();
    }

    const releaseYear = parseOptionalNumber(body.release_year, "Release year", 1888, 2100);
    if (releaseYear !== undefined) patch.release_year = Math.round(releaseYear);

    const runtime = parseOptionalNumber(body.runtime, "Runtime", 1, 1500);
    if (runtime !== undefined) patch.runtime = Math.round(runtime);

    const voteAverage = parseOptionalNumber(body.vote_average, "Rating", 0, 10);
    if (voteAverage !== undefined) patch.vote_average = voteAverage;

    return patch;
}

/* Fields the browser actually renders. Keeping the list payload small matters:
   the catalog is ~1,100 films and full documents carry unused TMDB metadata. */
const PUBLIC_MOVIE_FIELDS = [
    "title",
    "director",
    "release_year",
    "genres",
    "runtime",
    "vote_average",
    "overview",
    "poster_url"
];
const PUBLIC_MOVIE_SELECT = PUBLIC_MOVIE_FIELDS.join(" ");

function pickPublicMovie(movie) {
    if (!movie) return movie;
    const out = {};
    if (movie._id !== undefined) out._id = movie._id;
    for (const field of PUBLIC_MOVIE_FIELDS) {
        if (movie[field] !== undefined) out[field] = movie[field];
    }
    for (const flag of ["inWatchlist", "watched", "liked", "disliked"]) {
        if (movie[flag] !== undefined) out[flag] = movie[flag];
    }
    return out;
}

module.exports = {
    parseGenres,
    parseOptionalNumber,
    buildMoviePayload,
    buildMoviePatch,
    PUBLIC_MOVIE_SELECT,
    pickPublicMovie
};
