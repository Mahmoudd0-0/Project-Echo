const mongoose = require("mongoose");
const ensureAdminAccount = require("./seedAdmin");

let cachedConnection = null;
let adminSeeded = false;

const connectDB = async () => {
    const rawUri = typeof process.env.MONGODB_URI === "string" ? process.env.MONGODB_URI.trim() : "";
    const mongoUri = rawUri || "mongodb://127.0.0.1:27017/movieWatchlist";

    if (mongoose.connection.readyState === 1) {
        if (!adminSeeded) {
            await ensureAdminAccount();
            adminSeeded = true;
        }
        return mongoose.connection;
    }

    if (!cachedConnection) {
        cachedConnection = mongoose
            .connect(mongoUri, { serverSelectionTimeoutMS: 10000 })
            .then(async (conn) => {
                console.log("MongoDB Connected Successfully");
                if (!adminSeeded) {
                    await ensureAdminAccount();
                    adminSeeded = true;
                }
                return conn;
            })
            .catch((error) => {
                cachedConnection = null;
                console.log("Database Connection Failed:", error.message || error);
                throw error;
            });
    }

    return cachedConnection;
};

module.exports = connectDB;
