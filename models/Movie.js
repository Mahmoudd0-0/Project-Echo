const mongoose = require("mongoose");

const movieSchema = new mongoose.Schema({

    title: {
        type: String,
        required: true
    },

    director: String,
    release_year: Number,
    genres: [String],
    runtime: Number,
    vote_average: Number,
    overview: String,
    poster_url: String,

    inWatchlist: {
        type: Boolean,
        default: false
    },

    watched: {
        type: Boolean,
        default: false
    }

});

module.exports = mongoose.model("Movie", movieSchema);