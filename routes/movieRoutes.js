const express = require("express");
const router = express.Router();

const Movie = require("../models/Movie");
const User = require("../models/User");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { invalidateModelCache, recommendForUser, similarTo } = require("../services/recommender");
const {
    buildMoviePayload,
    buildMoviePatch,
    PUBLIC_MOVIE_SELECT,
    pickPublicMovie
} = require("../utils/movieFields");
const { registerTmdbRoutes } = require("../utils/tmdbRoutes");

router.use(requireAuth);

registerTmdbRoutes(router, requireAdmin);

function buildUserSets(user) {
    return {
        watchlistSet: new Set((user.watchlist || []).map((id) => String(id))),
        watchedSet: new Set((user.watched || []).map((id) => String(id))),
        likedSet: new Set((user.liked || []).map((id) => String(id))),
        dislikedSet: new Set((user.disliked || []).map((id) => String(id)))
    };
}

function withUserState(movieDoc, sets) {
    const id = String(movieDoc._id);
    const watched = sets.watchedSet.has(id);
    const inWatchlist = !watched && sets.watchlistSet.has(id);
    const liked = watched && sets.likedSet.has(id);
    const disliked = watched && !liked && sets.dislikedSet.has(id);
    return {
        ...movieDoc,
        inWatchlist,
        watched,
        liked,
        disliked
    };
}

// 1. Get all movies with the signed-in user's watchlist, watched, liked & disliked state
router.get("/", async (req, res) => {
    try {
        const movies = await Movie.find().select(PUBLIC_MOVIE_SELECT).lean();
        const sets = buildUserSets(req.user);
        res.json(movies.map((m) => withUserState(m, sets)));
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 2. Get personalized movie recommendations based on liked & disliked watched films
router.get("/recommendations", async (req, res) => {
    try {
        const movies = await Movie.find().lean();
        const sets = buildUserSets(req.user);
        const requestedLimit = Number(req.query.limit);
        const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
            ? Math.min(48, Math.round(requestedLimit))
            : 24;

        const rec = recommendForUser({
            movies,
            watchedSet: sets.watchedSet,
            likedSet: sets.likedSet,
            dislikedSet: sets.dislikedSet,
            limit
        });

        res.json({
            status: rec.status,
            likedCount: rec.likedCount,
            dislikedCount: rec.dislikedCount,
            results: rec.results.map((item) => ({
                ...withUserState(pickPublicMovie(item.movie), sets),
                similarity: item.similarity,
                matchPercent: item.matchPercent,
                becauseOf: item.becauseOf,
                reasons: item.reasons
            }))
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 3. Get films similar to a given movie (content-based, powers "More like this")
router.get("/:id/similar", async (req, res) => {
    try {
        const movies = await Movie.find().lean();
        const target = movies.find((movie) => String(movie._id) === String(req.params.id));
        if (!target) {
            return res.status(404).json({ message: "Movie not found" });
        }

        const requestedLimit = Number(req.query.limit);
        const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
            ? Math.min(12, Math.round(requestedLimit))
            : 6;

        const sets = buildUserSets(req.user);
        const results = similarTo({ movies, movieId: target._id, limit });

        res.json({
            results: results.map((item) => ({
                ...withUserState(pickPublicMovie(item.movie), sets),
                similarity: item.similarity,
                matchPercent: item.matchPercent
            }))
        });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// 4. Get one movie by ID with the signed-in user's state
router.get("/:id", async (req, res) => {
    try {
        const movie = await Movie.findById(req.params.id).select(PUBLIC_MOVIE_SELECT).lean();

        if (!movie) {
            return res.status(404).json({ message: "Movie not found" });
        }

        const sets = buildUserSets(req.user);
        res.json(withUserState(movie, sets));
    } catch (error) {
        if (error.name === "CastError") {
            return res.status(404).json({ message: "Movie not found" });
        }
        res.status(500).json({ message: error.message });
    }
});

// 5. Add a new movie (Admin only)
router.post("/", requireAdmin, async (req, res) => {
    try {
        const body = req.body || {};
        const movieData = {
            ...buildMoviePayload(body),
            inWatchlist: false,
            watched: false
        };

        const savedMovie = await Movie.create(movieData);
        invalidateModelCache();

        const wantWatched = Boolean(body.watched);
        const wantWatchlist = !wantWatched && Boolean(body.inWatchlist);

        if (wantWatched) {
            await User.updateOne(
                { _id: req.user._id },
                { $addToSet: { watched: savedMovie._id } }
            );
        } else if (wantWatchlist) {
            await User.updateOne(
                { _id: req.user._id },
                { $addToSet: { watchlist: savedMovie._id } }
            );
        }

        res.status(201).json({
            ...pickPublicMovie(savedMovie.toObject()),
            inWatchlist: wantWatchlist,
            watched: wantWatched,
            liked: false,
            disliked: false
        });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// 6. Update a movie (user-specific watchlist/watched/liked/disliked state; metadata edits require admin)
router.put("/:id", async (req, res) => {
    try {
        const { inWatchlist, watched, liked, disliked, ...movieFields } = req.body || {};
        const hasMetadataEdits = Object.keys(movieFields).length > 0;

        if (hasMetadataEdits && req.user.role !== "admin") {
            return res.status(403).json({ message: "Admin access required to edit movie metadata." });
        }

        const metadataPatch = hasMetadataEdits ? buildMoviePatch(movieFields) : {};

        let movie;
        if (Object.keys(metadataPatch).length > 0) {
            movie = await Movie.findByIdAndUpdate(
                req.params.id,
                metadataPatch,
                { new: true, runValidators: true }
            ).select(PUBLIC_MOVIE_SELECT).lean();
            invalidateModelCache();
        } else {
            movie = await Movie.findById(req.params.id).select(PUBLIC_MOVIE_SELECT).lean();
        }

        if (!movie) {
            return res.status(404).json({ message: "Movie not found" });
        }

        const sets = buildUserSets(req.user);
        const idStr = String(movie._id);
        let nextWatched = watched !== undefined ? Boolean(watched) : sets.watchedSet.has(idStr);
        let nextWatchlist = inWatchlist !== undefined ? Boolean(inWatchlist) : sets.watchlistSet.has(idStr);

        // Enforce mutual exclusion: a movie is either watched or on the watchlist, never both
        if (watched === true) {
            nextWatchlist = false;
        } else if (inWatchlist === true) {
            nextWatched = false;
        } else if (nextWatched && nextWatchlist) {
            nextWatchlist = false;
        }

        if (!nextWatched && (liked === true || disliked === true)) {
            return res.status(400).json({ message: "Only movies in your watched list can be liked or disliked." });
        }

        let nextLiked = false;
        let nextDisliked = false;
        if (nextWatched) {
            nextLiked = liked !== undefined ? Boolean(liked) : sets.likedSet.has(idStr);
            nextDisliked = disliked !== undefined ? Boolean(disliked) : sets.dislikedSet.has(idStr);
            if (liked === true) {
                nextDisliked = false;
            } else if (disliked === true) {
                nextLiked = false;
            } else if (nextLiked && nextDisliked) {
                nextDisliked = false;
            }
        }

        const hasStateChange =
            inWatchlist !== undefined ||
            watched !== undefined ||
            liked !== undefined ||
            disliked !== undefined;

        if (hasStateChange) {
            const updateOp = { $addToSet: {}, $pull: {} };

            if (nextWatchlist) updateOp.$addToSet.watchlist = movie._id;
            else updateOp.$pull.watchlist = movie._id;

            if (nextWatched) updateOp.$addToSet.watched = movie._id;
            else updateOp.$pull.watched = movie._id;

            if (nextLiked) updateOp.$addToSet.liked = movie._id;
            else updateOp.$pull.liked = movie._id;

            if (nextDisliked) updateOp.$addToSet.disliked = movie._id;
            else updateOp.$pull.disliked = movie._id;

            if (Object.keys(updateOp.$addToSet).length === 0) delete updateOp.$addToSet;
            if (Object.keys(updateOp.$pull).length === 0) delete updateOp.$pull;

            await User.updateOne({ _id: req.user._id }, updateOp);
        }

        res.json({
            ...movie,
            inWatchlist: nextWatchlist,
            watched: nextWatched,
            liked: nextLiked,
            disliked: nextDisliked
        });
    } catch (error) {
        if (error.name === "CastError") {
            return res.status(404).json({ message: "Movie not found" });
        }
        res.status(400).json({ message: error.message });
    }
});

// 7. Delete a movie permanently (Admin only)
router.delete("/:id", requireAdmin, async (req, res) => {
    try {
        const deletedMovie = await Movie.findByIdAndDelete(req.params.id);

        if (!deletedMovie) {
            return res.status(404).json({ message: "Movie not found" });
        }

        invalidateModelCache();

        await User.updateMany(
            {},
            {
                $pull: {
                    watchlist: deletedMovie._id,
                    watched: deletedMovie._id,
                    liked: deletedMovie._id,
                    disliked: deletedMovie._id
                }
            }
        );

        res.json({ message: "Movie deleted successfully" });
    } catch (error) {
        if (error.name === "CastError") {
            return res.status(404).json({ message: "Movie not found" });
        }
        res.status(500).json({ message: error.message });
    }
});

module.exports = router;
