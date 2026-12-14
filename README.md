# Project Echo — Movie Watchlist & AI Recommendation Platform

**Live Website:** https://project-echo-livid.vercel.app

Project Echo is a full-stack movie discovery, watchlist management, and AI-assisted film recommendation web application built with **Node.js**, **Express**, **MongoDB**, and the **Google Gemini API**.

---

## Key Features

- **Authentication & Role-Based Access (`user` & `admin`):** Registration, login, and logout backed by `scrypt` password hashing and database-stored `HttpOnly` session cookies (`7`-day TTL).
- **Interactive Film Catalog (`1,100+` films):** Search by title, director, genre, or release year, sort by rating, release year, or title (A–Z / Z–A), with pagination (`24` films per page) and detailed film modals.
- **Personal Watchlist & Watched Tracking:** Move movies between **Watchlist** and **Watched**, and rate watched films with **Like** / **Dislike** feedback.
- **Movie Details & Trailers:** Click any poster to open a details view with the full, scrollable plot summary and a **Watch trailer** button that searches YouTube for the first matching trailer and plays it in an embedded player.
- **Ask AI About This Film:** Ask a question from inside the movie modal and get a film-aware answer from the Gemini-powered assistant.
- **More Like This:** Every movie modal suggests six similar films using content-based similarity (plot/keyword overlap plus shared genres and directors).
- **Shareable Links & URL State:** Search, sort, and open movie details are reflected in the URL (`?q=...&sort=rating-desc`, `#movie/<id>`), so views can be bookmarked and shared; browser back/forward and Escape close the modal correctly, with focus trapped inside it.
- **Personalized Recommendations:** Content-based similarity engine (`services/recommender.js`) analyzing genres, directors, keywords, and plot overviews from liked/disliked films to generate match percentages and explanations.
- **Movie Request Tickets & Admin Inbox:** Users can submit tickets for missing films; administrators can review, inline-edit, approve (publishing directly to the catalog), or reject tickets, as well as add, edit, or delete catalog films.
- **Project Echo AI Chatbot:** Gemini-powered (`@google/genai`) movie assistant that opens by asking which film you want to discuss, supports multi-turn conversations, and politely steers off-topic questions back to movies.
- **Fast by Default:** Brotli/gzip response compression, a slim catalog API payload (only fields the UI renders), conditional `ETag` revalidation, lazy/async poster loading, and reduced-motion support.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | HTML5, CSS3 (Responsive Flexbox/Grid), Vanilla JavaScript (`public/`) |
| **Backend** | Node.js (`>=20.19.0`), Express 5 (`server.js`, `routes/`, `middleware/`) |
| **Database** | MongoDB Atlas + Mongoose 9 (`models/`, `config/db.js`) |
| **AI Integration** | Google Gemini Interactions API via `@google/genai` (`services/geminiChat.js`) |
| **Hosting & CI/CD** | Vercel (Serverless Express + Static Edge CDN) & GitHub auto-deploy |

---

## Test Account Login Details

You can sign in on the live site (https://project-echo-livid.vercel.app) or locally using the following verified test accounts:

| Role | Username | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Admin** | `admin` | `admin123` | Full catalog & watchlist access, Admin Dashboard, Ticket Inbox (approve/edit/reject), Add/Edit/Delete movies |
| **User** | `demo_user` | `demo1234` | Browse & search catalog, manage Watchlist/Watched & Like/Dislike, view Recommendations, submit movie tickets, use AI Chatbot |

> You can also create a new standard user account directly from the **Create account** tab on the sign-in page.

---

## How to Run Locally

### 1. Prerequisites
- **Node.js** `>=20.19.0`
- **MongoDB** (a MongoDB Atlas URI or a local MongoDB server at `mongodb://127.0.0.1:27017/movieWatchlist`)
- A **Google Gemini API key** from [Google AI Studio](https://aistudio.google.com/apikey)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` (or `APIkey.env`) in the project root and set your values:
```env
MONGODB_URI=mongodb+srv://<user>:<password>@cluster0.xxxxx.mongodb.net/movieWatchlist?retryWrites=true&w=majority
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.5-flash-lite
YOUTUBE_API_KEY=optional_youtube_data_api_v3_key
ADMIN_USERNAME=admin
ADMIN_PASSWORD=admin123
```
*(If `MONGODB_URI` is omitted, `config/db.js` falls back to `mongodb://127.0.0.1:27017/movieWatchlist`.)*
*(`YOUTUBE_API_KEY` is optional: trailer search uses the YouTube Data API v3 when it is set, otherwise it falls back to reading YouTube's public search results.)*

### 4. Start the Server
```bash
npm start
```
The app will be available at **http://localhost:3000**.

---

## Deploying Updates

- **Automatic GitHub Deployment (Recommended):** Push commits to the `main` branch (`git push`), and Vercel automatically builds and deploys updates to https://project-echo-livid.vercel.app.
- **Direct CLI Deployment:** Run `npm run deploy` (`npx vercel --prod`) after logging in once with `npx vercel login`.

---

## Project Structure

```text
MovieWatchlist/
├── api/index.js             # Vercel serverless entrypoint
├── config/
│   ├── db.js                # Cached MongoDB connection & startup seeding
│   └── seedAdmin.js         # Initial admin account creation
├── middleware/auth.js       # scrypt hashing, session cookies, requireAuth & requireAdmin
├── models/
│   ├── Movie.js             # Movie catalog schema
│   ├── MovieTicket.js       # User movie request ticket schema
│   ├── Session.js           # TTL-indexed session token schema
│   └── User.js              # User accounts, roles & watchlist/watched/liked/disliked refs
├── public/
│   ├── index.html           # Main application UI & modals
│   ├── script.js            # Client-side state, API integration & rendering
│   ├── style.css            # Responsive dark-theme styling
│   └── logo.png             # Brand icon
├── routes/
│   ├── authRoutes.js        # /api/auth (register, login, logout, me)
│   ├── chatRoutes.js        # /api/chat (status, general & movie chat)
│   ├── movieRoutes.js       # /api/movies (CRUD, user state, recommendations, similar films)
│   ├── ticketRoutes.js      # /api/tickets (submit, list, edit, approve, reject)
│   └── trailerRoutes.js     # /api/trailer (YouTube trailer search)
├── services/
│   ├── geminiChat.js        # Google Gemini Interactions API client
│   └── recommender.js       # Content-based TF/cosine similarity engine
├── utils/
│   ├── movieFields.js       # Payload normalization & validation
│   └── moviePayload.js      # Movie payload helpers
├── package.json
├── server.js                # Express app setup & local listener
└── vercel.json              # Vercel rewrites & cache headers
```

---

## Team Members

| Student Name | Student ID |
| :--- | :--- |
| Mahmoud Arafa | 692500682 |
| Begad Sameh | 692400620 |
| Gamal Sayed | 692400633 |
| Mohamed Osama | 692400638 |
