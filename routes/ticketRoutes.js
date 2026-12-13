const express = require("express");
const router = express.Router();

const Movie = require("../models/Movie");
const MovieTicket = require("../models/MovieTicket");
const { requireAuth, requireAdmin } = require("../middleware/auth");
const { invalidateModelCache } = require("../services/recommender");
const { buildMoviePayload } = require("../utils/movieFields");
const { searchMovies, getMovieDetails } = require("../services/tmdb");

router.use(requireAuth);

const STATUS_ORDER = { pending: 0, approved: 1, rejected: 2 };

// Search TMDB by movie title and return top matches plus full details for the best match
router.get("/tmdb/search", async (req, res) => {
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

// Fetch full TMDB metadata for a specific movie selection
router.get("/tmdb/movie/:tmdbId", async (req, res) => {
    try {
        const details = await getMovieDetails(req.params.tmdbId);
        res.json({ details });
    } catch (error) {
        res.status(error.statusCode || 502).json({
            message: error.message || "Could not load movie details from TMDB."
        });
    }
});

function applyTicketMovieFields(ticket, payload) {
    ticket.title = payload.title;
    ticket.director = payload.director;
    ticket.genres = payload.genres;
    ticket.overview = payload.overview;
    ticket.poster_url = payload.poster_url;
    ticket.release_year = payload.release_year;
    ticket.runtime = payload.runtime;
    ticket.vote_average = payload.vote_average;
}

function handleTicketError(res, error, fallbackStatus = 400) {
    if (error && error.name === "CastError") {
        return res.status(404).json({ message: "Ticket not found." });
    }
    return res.status(fallbackStatus).json({ message: error.message });
}

// Submit a new movie ticket when a user cannot find a film in search
router.post("/", async (req, res) => {
    try {
        const body = req.body || {};
        const movieData = buildMoviePayload(body);

        const ticket = await MovieTicket.create({
            ...movieData,
            notes: typeof body.notes === "string" ? body.notes.trim() : "",
            searchQuery: typeof body.searchQuery === "string" ? body.searchQuery.trim() : "",
            status: "pending",
            requestedBy: req.user._id,
            requestedByUsername: req.user.username
        });

        res.status(201).json(ticket);
    } catch (error) {
        handleTicketError(res, error, 400);
    }
});

// List all movie tickets for the admin inbox (pending first, newest first)
router.get("/", requireAdmin, async (req, res) => {
    try {
        const filter = {};
        if (["pending", "approved", "rejected"].includes(req.query.status)) {
            filter.status = req.query.status;
        }
        const tickets = await MovieTicket.find(filter).sort({ createdAt: -1 }).lean();
        tickets.sort((a, b) => {
            const diff = (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9);
            if (diff !== 0) return diff;
            return new Date(b.createdAt) - new Date(a.createdAt);
        });
        res.json(tickets);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Edit a pending movie ticket's details in the admin inbox
router.put("/:id", requireAdmin, async (req, res) => {
    try {
        const ticket = await MovieTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ message: "Ticket not found." });
        }
        if (ticket.status !== "pending") {
            return res.status(400).json({ message: "Only pending tickets can be edited." });
        }

        const body = req.body || {};
        const payload = buildMoviePayload(body);
        applyTicketMovieFields(ticket, payload);
        if (typeof body.notes === "string") {
            ticket.notes = body.notes.trim();
        }
        if (typeof body.adminNote === "string") {
            ticket.adminNote = body.adminNote.trim();
        }

        await ticket.save();
        res.json(ticket);
    } catch (error) {
        handleTicketError(res, error, 400);
    }
});

// Approve a pending ticket (optionally applying inline edits) and add the movie to the catalog
router.post("/:id/approve", requireAdmin, async (req, res) => {
    try {
        const ticket = await MovieTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ message: "Ticket not found." });
        }
        if (ticket.status !== "pending") {
            return res.status(400).json({ message: "This ticket has already been reviewed." });
        }

        const body = req.body || {};
        const hasEdits = Object.keys(body).some((k) =>
            ["title", "director", "release_year", "runtime", "vote_average", "genres", "poster_url", "overview"].includes(k)
        );

        const movieData = hasEdits
            ? buildMoviePayload(body)
            : buildMoviePayload({
                title: ticket.title,
                director: ticket.director,
                release_year: ticket.release_year,
                runtime: ticket.runtime,
                vote_average: ticket.vote_average,
                genres: ticket.genres,
                poster_url: ticket.poster_url,
                overview: ticket.overview
            });

        const savedMovie = await Movie.create({
            ...movieData,
            inWatchlist: false,
            watched: false
        });
        invalidateModelCache();

        applyTicketMovieFields(ticket, movieData);
        if (typeof body.adminNote === "string") {
            ticket.adminNote = body.adminNote.trim();
        }
        ticket.status = "approved";
        ticket.reviewedBy = req.user._id;
        ticket.reviewedByUsername = req.user.username;
        ticket.reviewedAt = new Date();
        ticket.createdMovieId = savedMovie._id;
        await ticket.save();

        res.status(201).json({
            ticket,
            movie: {
                ...savedMovie.toObject(),
                inWatchlist: false,
                watched: false,
                liked: false,
                disliked: false
            }
        });
    } catch (error) {
        handleTicketError(res, error, 400);
    }
});

// Reject a pending ticket
router.post("/:id/reject", requireAdmin, async (req, res) => {
    try {
        const ticket = await MovieTicket.findById(req.params.id);
        if (!ticket) {
            return res.status(404).json({ message: "Ticket not found." });
        }
        if (ticket.status !== "pending") {
            return res.status(400).json({ message: "This ticket has already been reviewed." });
        }

        const body = req.body || {};
        if (typeof body.adminNote === "string") {
            ticket.adminNote = body.adminNote.trim();
        }
        ticket.status = "rejected";
        ticket.reviewedBy = req.user._id;
        ticket.reviewedByUsername = req.user.username;
        ticket.reviewedAt = new Date();
        await ticket.save();

        res.json({ ticket });
    } catch (error) {
        handleTicketError(res, error, 400);
    }
});

module.exports = router;
