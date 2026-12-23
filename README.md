# RAGNAROK — The Realm of Rivals

The Realm of Rivals — Instant multiplayer party games, zero sign-up. Share a 5-character room code or `/r/CODE` invite link and play live across laptops and phones worldwide.

## Games Included

1. **Imposter** (`3–12 players`) — One-word or sentence clue social deduction with role reveal, suspicion markers, animated voting, and last-chance imposter guess.
2. **Word Chain** (`2–12 players`) — Classic, Hard, Chaos, Chosen/Random First Letter, Banned/Required Letters, Elimination & Mixed Elimination modes + Gen Z slang dictionary.
3. **Stopwatch Challenge** (`1–12 players`, Solo OK) — Hidden-clock precision modes: Target, Guess the Time, Free-form, Exact Time, Ladder, Bullseye, Don't Go Over, and Knockout.
4. **Trivia Blitz** (`1–12 players`, Solo OK) — 17 categories (World + India), 50:50 lifeline, Hint, Skip, Double-or-Nothing, Picture Quiz, and answer distribution bars.
5. **Guess the Logo** (`1–12 players`, Solo OK) — Progressive Blur, Pixelate, Zoom-out, Partial Reveal, and Static modes across 256 verified brand logos.
6. **Emoji Decoder** (`1–12 players`, Solo OK) — 322 word-by-word emoji puzzles rendered with offline Twemoji SVGs.
7. **Flag Frenzy** (`1–12 players`, Solo OK) — 195 verified 4:3 world flags with Easy/Medium/Hard lookalikes, Expert typed mode, and streak multipliers.
8. **Spot the Difference** (`1–12 players`, Solo OK) — Curated 4:3 difference puzzles, real Wikimedia photo edits, and procedural SVG scenes with Co-op & Race modes and 1.8× zoom.
9. **Higher or Lower** (`1–12 players`, Solo OK) — 12 sourced factual datasets (760 items, 700 local photos) across Survival, Score Attack, and Solo Endless modes.

## Setup

```bash
npm install
npm run validate-data
npm run build
npm start
```

- Production server listens on `0.0.0.0:${PORT || 3001}` and serves both the API/Socket.IO server and the built React client from one URL.
- Development mode (`npm run dev`) starts the Express/Socket.IO server on port `3001` and the Vite dev server on port `5173`.
- Health check: `GET /health` (and `GET /api/health`).

## Scripts

- `npm run dev` — Run server and client together in watch mode.
- `npm run build` — Compile `@ctp/shared`, build `@ctp/client`, and compile `@ctp/server`.
- `npm start` — Run the production server (prints local URL and Wi-Fi LAN URL).
- `npm test` — Run Vitest unit tests (`12` test suites, `62` tests).
- `npm run e2e` — Run Playwright multi-browser end-to-end smoke tests (`14` specs).
- `npm run validate-data` — Validate all `/data` JSON datasets and local image assets.

## Folder Map

- `/shared` — Site config (`SITE_CONFIG`), feature flags, room code helpers, Zod schemas, Socket.IO event types.
- `/server` — Express + Socket.IO server, `IRoomStore`, `MemoryRoomStore`, `RoomManager`, rate limiting, and authoritative game engines.
- `/client` — React + Vite + Tailwind CSS UI, light/dark themes, shared components, animated avatars/reactions, and lazy-loaded game screens.
- `/data` — Editable JSON game content (`about.json`, `imposter/`, `wordchain/`, `trivia/`, `logos/`, `emoji/`, `flags/`, `spot/`, `higherlower/`) and `validate.ts`.
- `/e2e` — Playwright multi-player smoke tests.

## Make It Playable From Anywhere

At startup, the server binds to `0.0.0.0` and prints your local Wi-Fi URL (for example `http://192.168.1.42:3001`) so anyone on the same Wi-Fi can join immediately.

### Option A: Temporary Public Link (Instant Demo for Friends Anywhere)

Start the server (`npm run build` then `npm start`), then expose port `3001`:

**Using Cloudflare Tunnel (`cloudflared`):**
```bash
cloudflared tunnel --protocol http2 --url http://localhost:3001
```
Share the generated `https://*.trycloudflare.com` link (room invite links automatically use that origin).

**Using ngrok:**
```bash
ngrok http 3001
```

### Option B: Permanent 1-Service Deployment (Recommended — Render / Railway / Fly.io)

Because multiplayer rooms use persistent WebSockets (`Socket.IO`), deploying as a single persistent Node.js Web Service gives you **one link** for friends anywhere in the world with zero split-hosting setup.

**Render (or use included `render.yaml` Blueprint):**
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`
- **Environment Variables:** `NODE_ENV=production`

**Railway:**
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Healthcheck Path:** `/health`
- **Environment Variables:** `NODE_ENV=production`

**Fly.io:**
- Build & run using `npm install && npm run build` and `npm start` listening on `0.0.0.0` port `3001` (or `process.env.PORT`), with `/health` check.

### Option C: Vercel (Frontend) + Render / Railway (WebSocket Backend)

Vercel cannot host long-lived `Socket.IO` WebSocket rooms in serverless functions, so pair **Vercel (static frontend)** with **Render or Railway (backend server)**:

1. **Deploy the backend** on Render or Railway using `render.yaml` (`npm install && npm run build`, `npm start`) and note its HTTPS URL (e.g. `https://ragnarok-the-realm-of-rivals.onrender.com`).
2. **Import this GitHub repo in Vercel** (root `vercel.json` is already configured with `outputDirectory: "client/dist"` and SPA route rewrites).
3. In Vercel **Project Settings → Environment Variables**, add:
   - `VITE_SERVER_URL=https://ragnarok-the-realm-of-rivals.onrender.com` (your backend URL, no trailing slash)
4. Redeploy on Vercel and share your `https://<your-app>.vercel.app` link with friends in any country.

## Adding a New Game

1. Implement a `ServerGameModule` in `/server/src/games/<game-id>/index.ts` and register it in `/server/src/games/index.ts`.
2. Implement a lazy-loaded `ClientGameModule` in `/client/src/games/<game-id>/index.ts` and register it in `/client/src/registry/index.ts`.
3. Enable its ID in `FEATURE_FLAGS.enabledGameIds` in `/shared/src/config.ts`.
4. Add its content JSON under `/data/<game-id>/` and a validator check in `/data/validate.ts`.
