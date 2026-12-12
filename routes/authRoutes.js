const express = require("express");
const router = express.Router();

const User = require("../models/User");
const {
    hashPassword,
    verifyPassword,
    createSession,
    clearSession,
    requireAuth
} = require("../middleware/auth");

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,30}$/;

function serializeUser(user) {
    return {
        id: String(user._id),
        username: user.username,
        role: user.role || "user"
    };
}

// Register a new account
router.post("/register", async (req, res) => {
    try {
        const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";

        if (!USERNAME_RE.test(rawUsername)) {
            return res.status(400).json({
                message: "Username must be 3–30 characters (letters, numbers, _ or -)."
            });
        }
        if (password.length < 6 || password.length > 128) {
            return res.status(400).json({
                message: "Password must be at least 6 characters."
            });
        }

        const usernameLower = rawUsername.toLowerCase();
        const existing = await User.findOne({ usernameLower }).select("_id").lean();
        if (existing) {
            return res.status(409).json({ message: "That username is already taken." });
        }

        const passwordHash = await hashPassword(password);
        const user = await User.create({
            username: rawUsername,
            usernameLower,
            passwordHash,
            watchlist: [],
            watched: []
        });

        await createSession(user._id, res);
        res.status(201).json({ user: serializeUser(user) });
    } catch (error) {
        if (error && error.code === 11000) {
            return res.status(409).json({ message: "That username is already taken." });
        }
        res.status(500).json({ message: error.message });
    }
});

// Log in to an existing account
router.post("/login", async (req, res) => {
    try {
        const rawUsername = typeof req.body?.username === "string" ? req.body.username.trim() : "";
        const password = typeof req.body?.password === "string" ? req.body.password : "";

        if (!rawUsername || !password) {
            return res.status(400).json({ message: "Username and password are required." });
        }

        const user = await User.findOne({ usernameLower: rawUsername.toLowerCase() });
        if (!user) {
            return res.status(401).json({ message: "Invalid username or password." });
        }

        const ok = await verifyPassword(password, user.passwordHash);
        if (!ok) {
            return res.status(401).json({ message: "Invalid username or password." });
        }

        await createSession(user._id, res);
        res.json({ user: serializeUser(user) });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Log out of the current session
router.post("/logout", async (req, res) => {
    try {
        await clearSession(req, res);
        res.json({ message: "Logged out" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// Get the currently signed-in account
router.get("/me", requireAuth, (req, res) => {
    res.json({ user: serializeUser(req.user) });
});

module.exports = router;
