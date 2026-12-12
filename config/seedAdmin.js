const User = require("../models/User");
const { hashPassword } = require("../middleware/auth");

/**
 * Ensure a default admin account exists so an administrator can always sign in.
 * Override credentials with ADMIN_USERNAME and ADMIN_PASSWORD environment variables.
 */
async function ensureAdminAccount() {
    const existingAdmin = await User.exists({ role: "admin" });
    if (existingAdmin) return;

    const username = (process.env.ADMIN_USERNAME || "admin").trim();
    const password = process.env.ADMIN_PASSWORD || "admin123";
    const usernameLower = username.toLowerCase();

    const collision = await User.findOne({ usernameLower }).select("_id").lean();
    if (collision) return;

    const passwordHash = await hashPassword(password);
    await User.create({
        username,
        usernameLower,
        passwordHash,
        role: "admin",
        watchlist: [],
        watched: []
    });
    console.log(`Default admin account created (username: "${username}")`);
}

module.exports = ensureAdminAccount;
