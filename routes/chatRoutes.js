const express = require("express");
const router = express.Router();

const Movie = require("../models/Movie");
const { requireAuth } = require("../middleware/auth");
const { askGemini, getGeminiConfig } = require("../services/geminiChat");

router.use(requireAuth);

router.get("/status", (req, res) => {
    const { apiKey, model } = getGeminiConfig();
    res.json({ configured: Boolean(apiKey), model });
});

async function handleChatRequest(req, res, explicitMovieId = null) {
    try {
        const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
        if (!message) {
            return res.status(400).json({ message: "Please enter a question." });
        }
        if (message.length > 2000) {
            return res.status(400).json({ message: "Question must be 2000 characters or fewer." });
        }

        const movieId = explicitMovieId || (typeof req.body?.movieId === "string" ? req.body.movieId.trim() : "");
        let movie = null;
        if (movieId) {
            movie = await Movie.findById(movieId).lean();
            if (!movie) {
                return res.status(404).json({ message: "Movie not found." });
            }
        }

        const previousInteractionId = typeof req.body?.previousInteractionId === "string"
            ? req.body.previousInteractionId
            : null;

        const result = await askGemini({
            message,
            movie,
            previousInteractionId
        });

        res.json({
            reply: result.reply,
            model: result.model,
            interactionId: result.interactionId,
            movieTitle: movie ? movie.title : null
        });
    } catch (error) {
        if (error && error.name === "CastError") {
            return res.status(404).json({ message: "Movie not found." });
        }
        const status = error.statusCode || 500;
        res.status(status).json({ message: error.message || "Failed to get AI response." });
    }
}

router.post("/", (req, res) => handleChatRequest(req, res));
router.post("/movie/:id", (req, res) => handleChatRequest(req, res, req.params.id));

module.exports = router;
