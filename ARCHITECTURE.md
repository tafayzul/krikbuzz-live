# Krikbuzz Live — Architecture & Engineering Decisions

## 1. High-Level Architecture

```text
Browser (React + Vite + Tailwind + PWA — Vercel Hobby)
   │  REST (HTTPS + JWT)                WebSocket (WSS /ws?matchId=demo&since=<seq>)
   ▼                                    ▼
┌──────────────────────────────────────────────────────────┐
│  Node.js + Express 5 + ws (Single Port on Render Free)   │
│  • Auth/RBAC (bcryptjs + JWT)                            │
│  • Match Simulator (TX + SELECT ... FOR UPDATE)          │
│  • WebSocket Rooms + Replay Buffer + 30s Heartbeat       │
│  • Predictions Scorer, Crowd Poll & Full Scorecard       │
│  • Sliding-Window Rate Limiters (Chat & Ask)             │
│  • Non-Blocking AI Hooks (@google/genai + Fallbacks)     │
└───────────────┬──────────────────────────┬───────────────┘
                │ pg Pool (SSL)            │ HTTPS (async / cooldown)
                ▼                          ▼
     Neon PostgreSQL (Singapore)     Gemini API (gemini-3.5-flash-lite)
```

## 2. Database Schema & Invariants
Schema is evolved safely using numbered SQL migrations (`server/sql/001_init.sql` and `server/sql/002_predictions_innings.sql`):

1. **`users`:** `role CHECK (role IN ('fan','admin'))`, unique email, `bcryptjs` password hash (cost `10`).
2. **`matches`:** String `id` (supports `"demo"`), tracks `innings`, `runs`, `wickets`, `legal_balls` (integer avoids base-6 decimal bugs like `1.6` overs), and monotonic `current_seq`.
3. **`balls`:** `UNIQUE (match_id, seq)` prevents duplicate deliveries and indexes `since=<seq>` replay queries. Stores cumulative score snapshots so replayed balls reconstruct exact scoreboard state.
4. **`predictions`:** `UNIQUE (match_id, user_id, innings, over_number)` (added in `002_predictions_innings.sql`) enforces one prediction per fan per over per innings at the database level — protecting against race conditions and double clicks.
5. **`chat_messages`:** Stores only messages approved by rate limiter and moderation.
6. **Additional Indexes:** `idx_chat_match_created` (`match_id, created_at DESC`) for fast chat history loading and `idx_predictions_match_user` (`match_id, user_id`) for prediction lookups.

## 3. Monotonic Sequence Numbers & Continuous Loop
- Each ball runs inside a PostgreSQL transaction using `SELECT ... FROM matches WHERE id = $1 FOR UPDATE` so concurrent triggers cannot produce duplicate or out-of-order `seq` numbers.
- When 20 overs or 10 wickets finish, the simulator swaps batting/bowling teams, resets score to `0/0 (0.0)`, increments internal `innings` (preventing prediction key collisions), and keeps `seq` strictly increasing.
- The UI maps internal `innings` to real cricket display labels: `Match Math.ceil(innings / 2) · Inn ((innings - 1) % 2) + 1`.

## 4. Zero-Gap, Zero-Duplicate WebSocket Replay
On connection to `/ws?matchId=demo&since=<seq>`:
1. Register client in match room with `replaying = true`, `buffer = []`, `lastSentSeq = since`.
2. Query `balls` where `seq > since ORDER BY seq ASC LIMIT 500` (capped at 500 rows to protect RAM on Render's 512 MB free tier).
3. Any live ball emitted *during* that SQL query is pushed to `client.buffer`.
4. Send replayed DB rows in ascending order, advancing `lastSentSeq`.
5. Sort & flush `client.buffer`, skipping any message with `seq <= lastSentSeq` (deduplication).
6. Send `{ type: "sync_complete", lastSeq }` and switch `replaying = false`.

A 30-second ping/pong heartbeat terminates dead connections to prevent memory leaks.

## 5. Non-Blocking AI, Moderation & Anti-Hallucination
- **Commentary (`server/src/lib/ai.js`):** Ball broadcast happens immediately after SQL `COMMIT`. Gemini runs asynchronously inside the `onBallEmitted` hook and emits `{ type: "commentary", seq, commentary, source }`. Cooldown (`15s`) + deterministic templates keep free-tier usage sustainable.
- **Moderation (`server/src/routes/chat.js`):** Sliding-window rate limit (5 msgs / 10s per user → HTTP `429`) executes **before** Gemini so spammers cannot exhaust AI quota. Layer-1 regex catches obvious abuse instantaneously; Layer-2 Gemini JSON classifier (`temperature: 0`, `responseMimeType: 'application/json'`) handles nuance/harassment and returns HTTP `422`.
- **Ask the Match (`server/src/routes/ask.js`):** Lightweight per-IP limit (**10 questions/min**) protects Gemini quota. Server aggregates exact batting, bowling, extras, and over stats from PostgreSQL, passes JSON with `temperature: 0.1`, and enforces exact refusal (`"I cannot answer that from the available match data."`) for unanswerable questions.
- **Innings Summary (`server/src/lib/summary.js`):** Structured 3-bullet JSON recap grounded strictly in scorecard stats and cached in memory by `matchId:innings:lastSeq` (max 30 entries) so repeat requests consume zero AI quota.

## 6. Prediction Locking, Scoring & Crowd Poll
- An over locks as soon as **any** ball exists in `balls` for `(match_id, innings, over_number)` — catching the edge case where the first ball of an over is a wide or no-ball.
- Ordered buckets `['0-5', '6-10', '11+']`: index distance `0` → **10 pts**, `1` → **3 pts**, `2` → **0 pts**.
- Each submitted prediction triggers a live `prediction_poll` WebSocket broadcast with anonymous bucket percentages.
- On the 6th legal ball of each over, `scoreCompletedOver` sums `total_runs` (including extras), updates predictions, and broadcasts `leaderboard_update`.

## 7. Scaling to 100,000 Concurrent Fans (Next Steps Beyond ₹0)
1. **Horizontal WebSocket Tier:** Run multiple Node.js WebSocket gateway pods behind an L7 load balancer. Each pod holds long-lived TCP sockets; reconnecting clients can land on *any* pod safely because replay state lives in PostgreSQL/Redis.
2. **Single Simulator Worker + Redis Pub/Sub:** Move the ball simulator into a **single separate worker process** (so `N` pods don't emit `N` balls every 2.5s). The worker publishes each committed ball **once** to a Redis channel (`match:demo`), and every WS pod fans it out to its local sockets.
3. **Redis Rate Limiter & Cache:** Move `userMessageTimestamps`, `/ask` IP limits, AI summary cache, and hot recent-ball slices (`seq` ring buffer) into Redis so `since=<seq>` reconnect storms hit memory instead of PostgreSQL.
4. **Database Scaling:** PgBouncer transaction pooling, read replicas for `/scorecard` and `/leaderboard`, and partitioning `balls` by `match_id` / date.
5. **Async AI Worker Queue:** Offload Gemini calls to a queue (BullMQ / SQS) so LLM latency never touches web/WS nodes, generating commentary once per ball rather than once per viewer.
6. **Edge Caching:** Serve static React assets and read-heavy match snapshots via CDN with short TTL.

## 8. Key Trade-Offs
- **Neon Free vs. Render Free Postgres:** Render's free PostgreSQL expires after 30 days (before the 31 Jan 2027 deadline), whereas Neon Free has no expiry and scales to zero when idle.
- **Single-instance in-memory simulator, rate limiter & summary cache:** Chosen for ₹0 simplicity; documented migration path to Redis + separate worker service for multi-instance scale.
- **Admin-controlled simulator with 10m idle auto-pause:** Protects Neon's 100 CU-hours/month free tier while guaranteeing evaluators can run continuous ≤3s deliveries anytime.
- **Raw SQL (`pg`) vs. ORM:** Keeps queries transparent, fast, and easy to reason about transactions (`FOR UPDATE`), constraints, and indexes.
