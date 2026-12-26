# Krikbuzz Live — A Live Cricket Match Centre with AI

A real-time full-stack cricket match centre built with **React + Vite + Tailwind CSS**, **Node.js + Express + WebSockets (`ws`)**, **PostgreSQL (Neon)**, and **Google Gemini API (free tier)** on a strict **₹0 budget**.

> **Live Demo:** [https://krikbuzz-live-rosy.vercel.app](https://krikbuzz-live-rosy.vercel.app)
>
> **Backend API (Health Check):** [https://krikbuzz-live-i29g.onrender.com/api/health](https://krikbuzz-live-i29g.onrender.com/api/health)
>
> **Architecture Docs:** [ARCHITECTURE.md](./ARCHITECTURE.md)
>
> **Match ID:** `demo`

---

## Features

### Mandatory (M1–M7)
- **M1 — Authentication & Roles:** Signup/Login with `bcryptjs` password hashing and signed JWTs. Server-enforced `fan` and `admin` roles (`401` vs `403`). Public signup always assigns `fan`.
- **M2 — Live Feed & Scoreboard:** Every delivery stored in PostgreSQL with a strictly increasing `seq`. Accurate runs, wickets, legal overs (extras like `WD`/`NB` do not increment legal balls), and run rate.
- **M3 — Real-Time WebSockets & Replay:** Endpoint `/ws?matchId=demo&since=<seq>`. Broadcasts `type: "ball"` JSON messages (<1s latency). Reconnecting clients receive **every missed ball in sequence before live updates** via a server-side replay buffer + deduplication.
- **M4 — Over Predictions & Leaderboard:** One prediction per fan per over (`0-5`, `6-10`, `11+`), locked immediately when an over starts (even on a wide/no-ball). Auto-scored on over completion: **10 pts exact**, **3 pts adjacent**, **0 pts opposite**. Live leaderboard updates over WebSocket.
- **M5 — Moderated Fan Chat:** Real-time WebSocket chat with a sliding-window rate limit (**max 5 messages / user / 10 seconds** → HTTP `429`) and 2-layer moderation (deterministic rules + Gemini AI JSON classifier → HTTP **`422`** for blocked messages).
- **M6 — AI Commentary & Ask the Match:**
  - Non-blocking one-line commentary per ball (broadcasts live ball immediately, pushes `type: "commentary"` asynchronously afterward).
  - Grounded **Ask the Match** uses only computed PostgreSQL match stats (`temperature: 0.1`) and refuses out-of-scope questions with `"I cannot answer that from the available match data."`
- **M7 — Product Quality:** Dark charcoal + emerald mobile-first Tailwind UI, loading/empty/error states, keyboard accessibility (`Escape` modal close, focus rings), and `aria-live` screen-reader support.

### Extra & Bonus Features
- **Pro Full Scorecard:** Batting table (dismissal, R, B, 4s, 6s, SR), Extras (`wd`, `nb`), Total, Fall of Wickets, Bowling table (O, R, W, WD, NB, Econ), and innings switcher.
- **Win Probability & Manhattan Chart:** Mathematical T20 win-probability bar and runs-per-over chart with wicket markers.
- **Live Crowd Prediction Poll:** Anonymous percentages updated live over WebSocket.
- **AI Innings Summary:** 3-bullet recap cached by `(matchId, innings, seq)` to save free-tier AI quota.
- **"Simulate 10s Disconnect" Button:** Live interactive proof of WebSocket missed-ball replay.
- **Voice Ask the Match & Wicket Alerts:** Browser Web Speech API mic input + spoken alerts + Web Audio chime + Notification API.
- **PWA / Offline Scorecard:** Web app manifest, service worker app-shell caching, and `localStorage` offline scorecard snapshot.

---

## API Contract

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health` | Public | Server & Neon PostgreSQL health check |
| `POST` | `/api/auth/signup` | Public | Register a new `fan` account |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `GET` | `/api/matches` | Public | List matches + live scoreboard |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Fetch missed deliveries in sequence |
| `POST` | `/api/matches/:id/predictions` | Auth | Submit prediction (`0-5`, `6-10`, `11+`) |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked fan leaderboard |
| `POST` | `/api/matches/:id/chat` | Auth | Post moderated fan chat (`422` blocked, `429` rate limit) |
| `POST` | `/api/matches/:id/ask` | Public | Grounded AI Q&A over stored match data |
| `POST` | `/api/matches/:id/simulate` | **Admin only** | Control ball simulator (`start`, `stop`, `once`) |
| `WS` | `/ws?matchId=demo&since=<seq>` | Public | Live balls, replay, commentary, chat, leaderboard updates |

Additional read helpers: `GET /api/matches/:id/chat`, `GET /api/matches/:id/scorecard`, `GET /api/matches/:id/summary`, `GET /api/matches/:id/predictions/poll`.

---

## Tech Stack (₹0 Free Tiers)
- **Frontend:** React, Vite, Tailwind CSS v4, `lucide-react` — **Vercel Hobby**
- **Backend:** Node.js, Express 5, `ws`, `bcryptjs`, `jsonwebtoken` — **Render Free Web Service**
- **Database:** PostgreSQL (`pg`) — **Neon Free Tier**
- **AI:** `@google/genai` (`gemini-3.5-flash-lite`) — **Google AI Studio Free Tier**

### Honest Free-Tier Limitations
- **Render Free** sleeps after **15 minutes** without inbound HTTP/WS traffic and takes **~30–60 seconds** to wake up (ephemeral filesystem; all data lives in PostgreSQL).
- **Neon Free** provides **100 CU-hours/month** and scales to zero when idle. The simulator auto-pauses after 10 minutes with 0 WebSocket viewers so quotas last across the evaluation period.
- **Gemini Free Tier** has tight RPM/RPD limits. Commentary uses a cooldown (`AI_COMMENTARY_COOLDOWN_MS`) + template fallback, summaries are cached per sequence number, and moderation/Q&A degrade gracefully when quota is exhausted.
- Free tiers do **not** guarantee 100% uninterrupted SLA uptime.

---

## Environment Variables

Templates are committed as `server/.env.example` and `client/.env.example` (real `.env` files are ignored via `.gitignore`).

### Backend (`server/.env`)
| Variable | Purpose |
|---|---|
| `PORT` | Server port locally (`5000`); auto-assigned on Render |
| `CLIENT_ORIGIN` | Allowed frontend origin for CORS (e.g. `https://krikbuzz-live-rosy.vercel.app`) |
| `DATABASE_URL` | Neon PostgreSQL connection string (`?sslmode=require`) |
| `JWT_SECRET` | Random secret key for signing JWT tokens |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `7d` or `30d`) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Used only by `npm run seed:admin` |
| `GEMINI_API_KEY` | Google AI Studio API key (free tier) |
| `GEMINI_MODEL` | Model ID (`gemini-3.5-flash-lite`) |
| `AI_COMMENTARY_COOLDOWN_MS` | Minimum ms between Gemini commentary calls (`15000`) |
| `NODE_VERSION` | Pinned on Render (`26.15.1`) |

### Frontend (`client/.env`)
| Variable | Purpose |
|---|---|
| `VITE_API_URL` | Backend base URL (`https://krikbuzz-live-i29g.onrender.com`) |
| `VITE_WS_URL` | WebSocket base URL (`wss://krikbuzz-live-i29g.onrender.com`) |

---

## Local Setup (Windows PowerShell)

### 1. Backend (`server/`)
```powershell
cd server
npm install
Copy-Item .env.example .env
# Fill DATABASE_URL, JWT_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD, GEMINI_API_KEY in server/.env
npm run migrate
npm run seed:admin
npm run dev
```

### 2. Frontend (`client/`)
Open a second terminal:
```powershell
cd client
npm install
Copy-Item .env.example .env
npm run dev
```
Open http://localhost:5173.

### 3. Run Automated Tests
```powershell
cd server
npm test
```

---

## Deployment (₹0 Stack)
1. **Neon PostgreSQL:** Create a free project (Singapore region) and run `npm run migrate` + `npm run seed:admin` locally against `DATABASE_URL`.
2. **Render Web Service:** Connect this repo with Root Directory `server`, Build Command `npm install`, Start Command `npm start`, Instance Type **Free**, and add the backend environment variables (excluding `PORT`).
3. **Vercel Hobby:** Import this repo with Root Directory `client`, Framework Preset `Vite`, and set `VITE_API_URL` (`https://...`) and `VITE_WS_URL` (`wss://...`).
4. **CORS Sync:** Set `CLIENT_ORIGIN` on Render to your exact Vercel production URL (no trailing slash).

---

## Test Accounts
- **Fan account:** Create any account instantly via **Sign up** (always assigned `fan`).
- **Admin account (local/deployed):** Seeded via `npm run seed:admin` using `ADMIN_EMAIL` / `ADMIN_PASSWORD` from environment variables. Admin credentials are kept private (shared only in the evaluation submission form, never committed to GitHub).

---

## AI Usage Disclosure
- **Model:** `gemini-3.5-flash-lite` via official `@google/genai` SDK (model ID configurable via `GEMINI_MODEL`).
- **Commentary:** Asynchronous post-commit hook with cooldown and deterministic fallback.
- **Moderation:** Layer-1 regex safety net + Layer-2 Gemini JSON classifier (`temperature: 0`).
- **Ask the Match:** Server computes exact stats from PostgreSQL and passes JSON context with `temperature: 0.1` and strict refusal instructions to prevent hallucinations.
- **Innings Summary:** 3-bullet JSON summary cached by `(matchId, innings, seq)`.
