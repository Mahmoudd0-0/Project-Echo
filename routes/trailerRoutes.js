const express = require("express");
const router = express.Router();

const { requireAuth } = require("../middleware/auth");

const CACHE_TTL_MS = 30 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map();

const YT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": "CONSENT=YES+cb; PREF=hl=en&gl=US"
};

function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > CACHE_TTL_MS) {
        cache.delete(key);
        return null;
    }
    return hit.value;
}

function cacheSet(key, value) {
    if (cache.size >= CACHE_MAX) {
        const oldest = cache.keys().next().value;
        cache.delete(oldest);
    }
    cache.set(key, { at: Date.now(), value });
}

function watchUrl(videoId) {
    return "https://www.youtube.com/watch?v=" + videoId;
}

/**
 * Official YouTube Data API v3 search (needs YOUTUBE_API_KEY).
 */
async function searchWithDataApi(query, apiKey) {
    const url = "https://www.googleapis.com/youtube/v3/search"
        + "?part=snippet&type=video&maxResults=1&videoEmbeddable=true&safeSearch=moderate"
        + "&q=" + encodeURIComponent(query)
        + "&key=" + encodeURIComponent(apiKey);

    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const data = await res.json().catch(() => null);

    if (!res.ok) {
        const reason = data?.error?.errors?.[0]?.reason
            || data?.error?.message
            || "YouTube API request failed.";
        const err = new Error(reason);
        err.statusCode = res.status === 403 ? 403 : 502;
        throw err;
    }

    const item = Array.isArray(data?.items) ? data.items[0] : null;
    const videoId = item?.id?.videoId;
    if (!videoId) return null;

    return {
        videoId,
        title: item.snippet?.title || null,
        channel: item.snippet?.channelTitle || null,
        source: "youtube-data-api"
    };
}

/**
 * Keyless fallback: read YouTube's public search results page and take the
 * first video id. Used when no API key is configured or the API call fails.
 */
async function searchWithHtml(query) {
    const queryString = "search_query=" + encodeURIComponent(query) + "&sp=EgIQAQ%253D%253D&hl=en&gl=US";
    const pages = [
        "https://www.youtube.com/results?" + queryString,
        "https://m.youtube.com/results?" + queryString
    ];

    let lastError = null;
    for (const page of pages) {
        try {
            const res = await fetch(page, {
                headers: YT_HEADERS,
                signal: AbortSignal.timeout(9000)
            });
            if (!res.ok) {
                lastError = new Error("YouTube search request failed (HTTP " + res.status + ").");
                continue;
            }
            const html = await res.text();
            const match = html.match(/"videoRenderer":\s*\{\s*"videoId":"([A-Za-z0-9_-]{11})"/)
                || html.match(/"videoId":"([A-Za-z0-9_-]{11})"/);
            if (match) {
                return {
                    videoId: match[1],
                    title: null,
                    channel: null,
                    source: "youtube-search"
                };
            }
        } catch (error) {
            lastError = error;
        }
    }

    if (lastError) {
        lastError.statusCode = 502;
        throw lastError;
    }
    return null;
}

async function findTrailer(query) {
    const cached = cacheGet(query);
    if (cached) return cached;

    let result = null;
    let apiError = null;
    const apiKey = process.env.YOUTUBE_API_KEY;

    if (apiKey) {
        try {
            result = await searchWithDataApi(query, apiKey);
        } catch (error) {
            apiError = error;
        }
    }
    if (!result) {
        result = await searchWithHtml(query);
    }
    if (!result && apiError) {
        throw apiError;
    }
    if (result) {
        result = { ...result, url: watchUrl(result.videoId) };
        cacheSet(query, result);
    }
    return result;
}

router.use(requireAuth);

// GET /api/trailer?title=Inception&year=2010
router.get("/", async (req, res) => {
    try {
        const title = typeof req.query.title === "string" ? req.query.title.trim() : "";
        if (!title) {
            return res.status(400).json({ message: "A movie title is required." });
        }
        if (title.length > 200) {
            return res.status(400).json({ message: "Movie title is too long." });
        }

        const rawYear = Number(req.query.year);
        const year = Number.isFinite(rawYear) && rawYear >= 1888 && rawYear <= 2100
            ? Math.round(rawYear)
            : null;

        const query = year ? `${title} (${year}) trailer` : `${title} trailer`;
        const found = await findTrailer(query);

        if (!found) {
            return res.status(404).json({ message: "No trailer found on YouTube.", query });
        }

        res.json({
            videoId: found.videoId,
            title: found.title,
            channel: found.channel,
            query,
            url: found.url,
            embedUrl: "https://www.youtube.com/embed/" + found.videoId,
            source: found.source
        });
    } catch (error) {
        const status = error.statusCode || 502;
        res.status(status).json({ message: error.message || "Could not search YouTube." });
    }
});

module.exports = router;
