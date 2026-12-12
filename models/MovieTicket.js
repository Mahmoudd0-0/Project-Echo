const mongoose = require("mongoose");

const movieTicketSchema = new mongoose.Schema({
    requestedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    requestedByUsername: {
        type: String,
        required: true,
        trim: true
    },
    title: {
        type: String,
        required: true,
        trim: true
    },
    director: {
        type: String,
        default: "",
        trim: true
    },
    release_year: Number,
    runtime: Number,
    vote_average: Number,
    genres: {
        type: [String],
        default: []
    },
    poster_url: {
        type: String,
        default: "",
        trim: true
    },
    overview: {
        type: String,
        default: "",
        trim: true
    },
    notes: {
        type: String,
        default: "",
        trim: true
    },
    searchQuery: {
        type: String,
        default: "",
        trim: true
    },
    status: {
        type: String,
        enum: ["pending", "approved", "rejected"],
        default: "pending"
    },
    adminNote: {
        type: String,
        default: "",
        trim: true
    },
    reviewedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    },
    reviewedByUsername: {
        type: String,
        default: "",
        trim: true
    },
    reviewedAt: Date,
    createdMovieId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie"
    },
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("MovieTicket", movieTicketSchema);
