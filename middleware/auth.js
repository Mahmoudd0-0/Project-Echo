const crypto = require("crypto");
const { promisify } = require("util");
const Session = require("../models/Session");
const User = require("../models/User");

const scryptAsync = promisify(crypto.scrypt);

const COOKIE_NAME = "project_echo_sid";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/**
 * Parse an HTTP Cookie header string into a key-value map.
 */
function parseCookies(cookieHeader) {
    const cookies = {};
    if (!cookieHeader) return cookies;

    cookieHeader.split(";").forEach((part) => {
        const idx = part.indexOf("=");
        if (idx === -1) return;
        const key = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        if (key) {
            try {
                cookies[key] = decodeURIComponent(val);
            } catch {
                cookies[key] = val;
            }
        }
    });
    return cookies;
}

/**
 * Hash a plaintext password with a random 16-byte salt using scrypt.
 */
async function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = await scryptAsync(password, salt, 64);
    return `${salt}:${derived.toString("hex")}`;
}

/**
 * Verify a plaintext password against a stored "salt:hash" string.
 */
async function verifyPassword(password, storedHash) {
    if (!storedHash || !storedHash.includes(":")) return false;
    const [salt, keyHex] = storedHash.split(":");
    const keyBuf = Buffer.from(keyHex, "hex");
    const derived = await scryptAsync(password, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
}

/**
 * Create a new database-backed session and attach the HttpOnly session cookie.
 */
async function createSession(userId, res) {
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);

    await Session.create({ token, userId, expiresAt });

    res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: SESSION_TTL_MS
    });

    return token;
}

/**
 * Delete the current session from the database and clear the session cookie.
 */
async function clearSession(req, res) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[COOKIE_NAME];
    if (token) {
        await Session.deleteOne({ token });
    }
    res.clearCookie(COOKIE_NAME, {
        httpOnly: true,
        sameSite: "lax",
        path: "/"
    });
}

/**
 * Express middleware that requires a valid authenticated session.
 */
async function requireAuth(req, res, next) {
    try {
        const cookies = parseCookies(req.headers.cookie);
        const token = cookies[COOKIE_NAME];
        if (!token) {
            return res.status(401).json({ message: "Authentication required" });
        }

        const session = await Session.findOne({
            token,
            expiresAt: { $gt: new Date() }
        });

        if (!session) {
            res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
            return res.status(401).json({ message: "Session expired. Please log in again." });
        }

        const user = await User.findById(session.userId).select("-passwordHash");
        if (!user) {
            await Session.deleteOne({ _id: session._id });
            res.clearCookie(COOKIE_NAME, { httpOnly: true, sameSite: "lax", path: "/" });
            return res.status(401).json({ message: "Authentication required" });
        }

        req.user = user;
        req.sessionToken = token;
        next();
    } catch (error) {
        res.status(500).json({ message: "Authentication check failed" });
    }
}

/**
 * Express middleware that requires the authenticated user to have the admin role.
 */
function requireAdmin(req, res, next) {
    if (!req.user || req.user.role !== "admin") {
        return res.status(403).json({ message: "Admin access required." });
    }
    next();
}

module.exports = {
    hashPassword,
    verifyPassword,
    createSession,
    clearSession,
    requireAuth,
    requireAdmin
};
