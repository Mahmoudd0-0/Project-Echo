const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    username: {
        type: String,
        required: true,
        trim: true,
        minlength: 3,
        maxlength: 30
    },
    usernameLower: {
        type: String,
        required: true,
        unique: true,
        lowercase: true,
        trim: true
    },
    passwordHash: {
        type: String,
        required: true
    },
    role: {
        type: String,
        enum: ["user", "admin"],
        default: "user"
    },
    watchlist: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie"
    }],
    watched: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie"
    }],
    liked: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie"
    }],
    disliked: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Movie"
    }],
    createdAt: {
        type: Date,
        default: Date.now
    }
});

module.exports = mongoose.model("User", userSchema);
