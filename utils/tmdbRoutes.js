const { searchMovies, getMovieDetails } = require("../services/tmdb");

/**
 * Register shared TMDB search and movie-details endpoints on a router.
 */
function registerTmdbRoutes(router, ...middlewares) {
    router.get("/tmdb/search", ...middlewares, async (req, res) => {
        try {
            const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
            if (!query) {
                return res.status(400).json({ message: "A movie title query is required." });
            }
            if (query.length > 200) {
                return res.status(400).json({ message: "Search query is too long." });
            }
            const data = await searchMovies(query);
            res.json(data);
        } catch (error) {
            res.status(error.statusCode || 502).json({
                message: error.message || "Could not search TMDB right now."
            });
        }
    });

    router.get("/tmdb/movie/:tmdbId", ...middlewares, async (req, res) => {
        try {
            const details = await getMovieDetails(req.params.tmdbId);
            res.json({ details });
        } catch (error) {
            res.status(error.statusCode || 502).json({
                message: error.message || "Could not load movie details from TMDB."
            });
        }
    });
}

module.exports = { registerTmdbRoutes };
