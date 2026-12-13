const MAX_FEATURES = 5000;

const STOP_WORDS = new Set([
    "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are",
    "aren", "as", "at", "be", "because", "been", "before", "being", "below", "between", "both",
    "but", "by", "can", "could", "did", "do", "does", "doing", "don", "down", "during", "each",
    "few", "for", "from", "further", "had", "has", "have", "having", "he", "her", "here", "hers",
    "herself", "him", "himself", "his", "how", "i", "if", "in", "into", "is", "it", "its",
    "itself", "just", "me", "more", "most", "my", "myself", "no", "nor", "not", "now", "of",
    "off", "on", "once", "only", "or", "other", "our", "ours", "ourselves", "out", "over",
    "own", "s", "same", "she", "should", "so", "some", "such", "t", "than", "that", "the",
    "their", "theirs", "them", "themselves", "then", "there", "these", "they", "this", "those",
    "through", "to", "too", "under", "until", "up", "very", "was", "we", "were", "what",
    "when", "where", "which", "while", "who", "whom", "why", "will", "with", "you", "your",
    "yours", "yourself", "yourselves"
]);

let cachedModel = null;

function invalidateModelCache() {
    cachedModel = null;
}

function parseList(val) {
    if (Array.isArray(val)) {
        return val.map((x) => String(x).trim()).filter(Boolean);
    }
    if (!val) return [];
    let s = String(val).trim();
    if (!s) return [];
    if (s.startsWith("[")) {
        try {
            const parsed = JSON.parse(s.replace(/'/g, '"'));
            if (Array.isArray(parsed)) {
                return parsed
                    .map((x) => (typeof x === "string" ? x : (x && x.name) || ""))
                    .map((x) => String(x).trim())
                    .filter(Boolean);
            }
        } catch {}
        s = s.replace(/[\[\]'"]/g, "");
    }
    return s.split(/[|,;]/).map((x) => x.trim()).filter(Boolean);
}

/**
 * Collapse multi-word entities into a single token (mirrors normalize_token in preprocess.py),
 * e.g. "Science Fiction" -> "sciencefiction", "Andrew Stanton" -> "andrewstanton".
 */
function normalizeToken(token) {
    return String(token || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function tokenizeOverview(text) {
    if (!text) return [];
    return String(text)
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function extractMovieFeature(movie) {
    const id = String(movie._id);
    const title = movie.title != null && String(movie.title).trim() !== ""
        ? String(movie.title)
        : "Untitled";
    const genresList = parseList(movie.genres);
    const keywordsList = parseList(movie.keywords);
    const directorList = parseList(movie.director);
    const overviewWords = tokenizeOverview(movie.overview);

    const rawTokens = [];
    for (const w of overviewWords) rawTokens.push(w);
    for (const g of genresList) {
        const tok = normalizeToken(g);
        if (tok) rawTokens.push(tok);
    }
    for (const k of keywordsList) {
        const tok = normalizeToken(k);
        if (tok) rawTokens.push(tok);
    }
    for (const d of directorList) {
        const tok = normalizeToken(d);
        if (tok) rawTokens.push(tok);
    }

    return {
        id,
        title,
        movie,
        genresList,
        keywordsList,
        directorList,
        genresLower: new Map(genresList.map((g) => [g.toLowerCase(), g])),
        keywordsLower: new Map(keywordsList.map((k) => [k.toLowerCase(), k])),
        directorLower: new Map(directorList.map((d) => [d.toLowerCase(), d])),
        rawTokens
    };
}

/**
 * Build a CountVectorizer-style sparse bag-of-words model over the catalog (top MAX_FEATURES tokens).
 */
function buildModel(movies) {
    const features = movies.map(extractMovieFeature);

    // Count global token frequencies to select the top MAX_FEATURES vocabulary
    const globalFreq = new Map();
    for (const feat of features) {
        for (const tok of feat.rawTokens) {
            globalFreq.set(tok, (globalFreq.get(tok) || 0) + 1);
        }
    }

    const vocab = new Set(
        Array.from(globalFreq.entries())
            .sort((a, b) => b[1] - a[1])
            .slice(0, MAX_FEATURES)
            .map(([tok]) => tok)
    );

    const byId = new Map();
    for (const feat of features) {
        const counts = new Map();
        for (const tok of feat.rawTokens) {
            if (!vocab.has(tok)) continue;
            counts.set(tok, (counts.get(tok) || 0) + 1);
        }

        let sumSq = 0;
        for (const c of counts.values()) {
            sumSq += c * c;
        }
        feat.counts = counts;
        feat.norm = Math.sqrt(sumSq);
        delete feat.rawTokens;
        byId.set(feat.id, feat);
    }

    return { features, byId };
}

function getModel(movies) {
    if (!cachedModel || cachedModel.features.length !== movies.length) {
        cachedModel = buildModel(movies);
    }
    return cachedModel;
}

function cosineSimilarity(featA, featB) {
    if (!featA || !featB || featA.norm === 0 || featB.norm === 0) return 0;

    // Iterate over the smaller sparse map for speed
    const [small, large] = featA.counts.size <= featB.counts.size
        ? [featA.counts, featB.counts]
        : [featB.counts, featA.counts];

    let dot = 0;
    for (const [tok, val] of small.entries()) {
        const other = large.get(tok);
        if (other !== undefined) {
            dot += val * other;
        }
    }
    return dot / (featA.norm * featB.norm);
}

function explainRecommendation(likedFeat, candidateFeat) {
    if (!likedFeat || !candidateFeat) return [];
    const reasons = [];

    const sharedGenres = [];
    for (const [k, label] of candidateFeat.genresLower.entries()) {
        if (likedFeat.genresLower.has(k)) sharedGenres.push(label);
    }
    if (sharedGenres.length) {
        reasons.push({ label: "Genres", items: sharedGenres.slice(0, 4) });
    }

    const sharedDirectors = [];
    for (const [k, label] of candidateFeat.directorLower.entries()) {
        if (likedFeat.directorLower.has(k)) sharedDirectors.push(label);
    }
    if (sharedDirectors.length) {
        reasons.push({ label: "Director", items: sharedDirectors.slice(0, 2) });
    }

    const sharedKeywords = [];
    for (const [k, label] of candidateFeat.keywordsLower.entries()) {
        if (likedFeat.keywordsLower.has(k)) sharedKeywords.push(label);
    }
    if (sharedKeywords.length) {
        reasons.push({ label: "Keywords", items: sharedKeywords.slice(0, 4) });
    }

    return reasons;
}

/**
 * Generate personalized movie recommendations using content-based cosine similarity
 * over the user's liked and disliked watched movies.
 */
function recommendForUser({ movies, watchedSet, likedSet, dislikedSet, limit = 24 }) {
    const model = getModel(movies);

    const likedFeatures = [];
    for (const id of likedSet) {
        const feat = model.byId.get(id);
        if (feat) likedFeatures.push(feat);
    }

    const dislikedFeatures = [];
    for (const id of dislikedSet) {
        const feat = model.byId.get(id);
        if (feat) dislikedFeatures.push(feat);
    }

    if (likedFeatures.length === 0 && dislikedFeatures.length === 0) {
        return {
            status: "empty",
            likedCount: 0,
            dislikedCount: 0,
            results: []
        };
    }

    const candidates = [];
    for (const cand of model.features) {
        if (watchedSet.has(cand.id) || likedSet.has(cand.id) || dislikedSet.has(cand.id)) {
            continue;
        }

        let likeScore = 0;
        let maxLikeSim = 0;
        let bestLiked = null;

        if (likedFeatures.length > 0) {
            let sumLikeSim = 0;
            for (const likedFeat of likedFeatures) {
                const sim = cosineSimilarity(cand, likedFeat);
                sumLikeSim += sim;
                if (sim > maxLikeSim) {
                    maxLikeSim = sim;
                    bestLiked = likedFeat;
                }
            }
            const meanLikeSim = sumLikeSim / likedFeatures.length;
            likeScore = 0.6 * meanLikeSim + 0.4 * maxLikeSim;
        }

        let dislikePenalty = 0;
        if (dislikedFeatures.length > 0) {
            let sumDislikeSim = 0;
            let maxDislikeSim = 0;
            for (const dislikedFeat of dislikedFeatures) {
                const sim = cosineSimilarity(cand, dislikedFeat);
                sumDislikeSim += sim;
                if (sim > maxDislikeSim) {
                    maxDislikeSim = sim;
                }
            }
            const meanDislikeSim = sumDislikeSim / dislikedFeatures.length;
            dislikePenalty = 0.6 * meanDislikeSim + 0.4 * maxDislikeSim;
        }

        const netScore = likeScore - 0.85 * dislikePenalty;
        const rating = Number(cand.movie.vote_average) || 0;
        const popularity = Number(cand.movie.popularity) || 0;

        candidates.push({
            movie: cand.movie,
            netScore,
            similarity: Number(Math.max(0, netScore).toFixed(4)),
            matchPercent: Math.min(99, Math.max(0, Math.round(netScore * 100))),
            becauseOf: bestLiked && maxLikeSim > 0 ? bestLiked.title : null,
            reasons: bestLiked && maxLikeSim > 0 ? explainRecommendation(bestLiked, cand) : [],
            rating,
            popularity
        });
    }

    candidates.sort((a, b) => {
        if (b.netScore !== a.netScore) return b.netScore - a.netScore;
        if (b.rating !== a.rating) return b.rating - a.rating;
        return b.popularity - a.popularity;
    });

    const top = candidates.slice(0, Math.max(1, limit));

    return {
        status: "ok",
        likedCount: likedFeatures.length,
        dislikedCount: dislikedFeatures.length,
        results: top
    };
}

function jaccardSimilarity(listA = [], listB = []) {
    const a = new Set(listA.map((x) => String(x).toLowerCase()).filter(Boolean));
    const b = new Set(listB.map((x) => String(x).toLowerCase()).filter(Boolean));
    if (!a.size || !b.size) return 0;
    let shared = 0;
    for (const value of a) {
        if (b.has(value)) shared++;
    }
    return shared / (a.size + b.size - shared);
}

function sharesValue(first, second) {
    for (const [value] of first) {
        if (second.has(value)) return true;
    }
    return false;
}

/**
 * Content-based "more like this": combine overview/keyword cosine similarity
 * with genre overlap and director match. Pure cosine over sparse text scores
 * every pair low, so genre/director signals keep the ranking meaningful.
 * Complements recommendForUser, which is taste-based.
 */
function similarTo({ movies, movieId, limit = 6 }) {
    const model = getModel(movies);
    const target = model.byId.get(String(movieId));
    if (!target) return [];

    const results = [];
    for (const candidate of model.features) {
        if (candidate.id === target.id) continue;

        const textSim = cosineSimilarity(target, candidate);
        const genreSim = jaccardSimilarity(target.genresList, candidate.genresList);
        const directorSim = sharesValue(target.directorLower, candidate.directorLower) ? 1 : 0;
        const score = Math.min(1, 0.55 * textSim + 0.35 * genreSim + 0.1 * directorSim);
        if (score <= 0.01) continue;

        results.push({
            movie: candidate.movie,
            similarity: Number(score.toFixed(4)),
            matchPercent: Math.min(99, Math.max(1, Math.round(score * 100)))
        });
    }

    results.sort((a, b) => {
        if (b.similarity !== a.similarity) return b.similarity - a.similarity;
        return (Number(b.movie.vote_average) || 0) - (Number(a.movie.vote_average) || 0);
    });

    return results.slice(0, Math.max(1, limit));
}

module.exports = {
    invalidateModelCache,
    recommendForUser,
    similarTo,
    extractMovieFeature,
    cosineSimilarity
};
