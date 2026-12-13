const express = require("express");
const compression = require("compression");
const fs = require("fs");
const path = require("path");

function loadDotEnv() {
    for (const filename of [".env", "APIkey.env"]) {
        const envPath = path.join(__dirname, filename);
        if (!fs.existsSync(envPath)) continue;
        const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
        for (const raw of lines) {
            const line = raw.trim();
            if (!line || line.startsWith("#")) continue;
            const idx = line.indexOf("=");
            if (idx === -1) continue;
            const key = line.slice(0, idx).trim();
            let val = line.slice(idx + 1).trim();
            if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
                val = val.slice(1, -1);
            }
            if (key && process.env[key] === undefined) {
                process.env[key] = val;
            }
        }
    }
}

loadDotEnv();

const connectDB = require("./config/db");
const authRoutes = require("./routes/authRoutes");
const movieRoutes = require("./routes/movieRoutes");
const ticketRoutes = require("./routes/ticketRoutes");
const chatRoutes = require("./routes/chatRoutes");
const trailerRoutes = require("./routes/trailerRoutes");

const app = express();

app.disable("x-powered-by");
app.use(compression());
app.use(express.json());

// API payloads carry per-user watchlist flags, so they must stay private, but
// ETag revalidation lets repeat loads return a tiny 304 instead of the catalog.
app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "private, no-cache");
    next();
});

// Ensure MongoDB is connected before handling API requests (required on serverless cold starts)
app.use("/api", async (req, res, next) => {
    try {
        await connectDB();
        next();
    } catch (error) {
        res.status(503).json({ message: "Database connection unavailable." });
    }
});

app.use("/api/auth", authRoutes);
app.use("/api/movies", movieRoutes);
app.use("/api/tickets", ticketRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/trailer", trailerRoutes);
app.use("/api", (req, res) => {
    res.status(404).json({ message: "API endpoint not found." });
});

// Serve the frontend (public/index.html, style.css, script.js).
// ETags let browsers revalidate cheaply (304) instead of downloading every asset again.
app.use(express.static(path.join(__dirname, "public"), {
    etag: true,
    lastModified: true,
    maxAge: 0,
    setHeaders: (res, filePath) => {
        res.setHeader("Cache-Control", filePath.endsWith("index.html")
            ? "no-cache"
            : "public, max-age=0, must-revalidate");
    }
}));

if (require.main === module) {
    connectDB().catch(() => {});
    const PORT = process.env.PORT || 3000;
    app.listen(PORT, () => {
        console.log(`Server running on http://localhost:${PORT}`);
    });
}

module.exports = app;