# UNO No Mercy — real-time multiplayer

Browser-based multiplayer **UNO Show 'em No Mercy** for 2–6 players. Create a private room, send the invite link
(WhatsApp share built in), and play together in real time. No accounts, no downloads.

**Stack:** Next.js (App Router) + TypeScript · Tailwind CSS · Neon PostgreSQL · Drizzle ORM · Zod · Vercel

## How real-time works (and why there is no WebSocket server)

Vercel serverless functions cannot hold WebSocket connections. Instead of adding a second hosting provider, the game uses a
**server-authoritative state in Postgres + short polling**:

* The whole game state (hands, draw pile, turn, penalties) lives server-side in Neon, one row per round.
* Every change bumps a `rev` counter on the room. Clients poll `GET /api/rooms/:code/state?rev=N` about once a second; if nothing
  changed the server answers with a tiny `{unchanged:true}`. After your own action the response already contains the new state,
  so your own moves feel instant. Typical latency for other players' moves: ≤ ~1 s.
* Actions are serialised per room with a row lock (`SELECT … FOR UPDATE`), so two players can never act at the same time.
* If you later want true push, swap the polling hook in `src/components/RoomClient.tsx` for Ably/Pusher/PartyKit; the server API is unchanged.

## Security model

* Game logic runs only on the server (`src/lib/engine`). The client sends *intent* ("play card 42, colour blue"); the server
  checks turn, ownership and legality.
* Each player gets a random secret token (stored in their browser only; the DB keeps just its SHA-256 hash).
  A player's view contains **only their own hand** — opponents' cards and the draw pile never leave the server.
* Nicknames are unique per room (case-insensitive); inputs are validated with Zod; rooms expire after 24 h of inactivity and are cleaned up automatically.

## Rules implemented

Source: Mattel's official instruction sheet (HWV18). 168-card deck: per colour 0–9 ×2, Skip ×3, Reverse ×3, Draw 2 ×3, Draw 4 ×3,
Discard All ×3, Skip Everyone ×2; plus Wild Reverse Draw 4 ×8, Wild Draw 6 ×4, Wild Draw 10 ×4, Wild Color Roulette ×4.
(The sheet gives the 168 total; the per-card split is the community-documented distribution that adds up to it.)

| Rule | Behaviour |
|---|---|
| Matching | colour, number or symbol; wilds always playable |
| Draw cards | +2, +4, Wild Reverse +4, Wild +6, Wild +10; **stack with equal or higher value** (any colour); or take the whole penalty and lose your turn |
| No playable card | draw until you get a playable card, then play it (you can't draw voluntarily while holding a playable card) |
| Skip / Reverse | Reverse acts as Skip with two players |
| Skip Everyone | you play again |
| Wild Reverse +4 | reverses, +4 the other way; with two players the penalty comes back to you |
| Color Roulette | next player names a colour, draws until it appears (wilds don't count), keeps all, loses turn; the named colour becomes active\* |
| Discard All | dump every card of that colour from your hand |
| 7 / 0 | 7: swap hands with anyone (host toggle) · 0: every hand moves one seat in the direction of play |
| Mercy rule | reaching 25 cards knocks you out (host can change the limit) |
| UNO | one card left and not called before the next player acts → anyone can catch you: draw 2 |
| Winning | first to empty their hand, or last player standing; optional points-to-1000 scoring (+250 per knocked-out player) |

\* The sheet doesn't say which colour is active after Roulette; this implementation uses the colour the victim names.

Host settings: 7-0, stacking, mercy limit, starting hand, missed-UNO penalty, scoring target.

## Local development

```bash
npm install
cp .env.example .env.local        # set DATABASE_URL
npm run db:migrate                # creates the tables (idempotent)
npm run dev                       # http://localhost:3000
npm test                          # rules engine: scenario tests + 800 simulated games
```

Integration tests (need a local Postgres in `DATABASE_URL`): `npx tsx tests/service.test.ts`.
Multi-browser end-to-end test (Playwright): `python3 tests/e2e/multi_browser.py` against a running server.

## Environment variables

| Name | Required | Description |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string. On Neon use the pooled string (`-pooler`) with `sslmode=require`. |

No other secrets are needed. Never commit `.env*` files (they are git-ignored).

## Deploying to Vercel

1. Push this repo to GitHub and **Import** it in Vercel (framework: Next.js is auto-detected).
2. Add a Neon database (Vercel → Storage → Neon) or any Postgres, and set `DATABASE_URL` for Production/Preview.
3. Run `DATABASE_URL=… npm run db:migrate` once to create the tables.
4. Deploy. Every `git push` to `main` redeploys automatically.

`vercel.json` pins functions to `sin1` (Singapore); change it to the region nearest your Neon database.

## Layout

```
src/lib/engine/      pure rules engine (types.ts is shared with the browser, engine.ts is server-only)
src/lib/service.ts   rooms, auth, lobby + game actions, stats, AFK handling, cleanup
src/app/api/…        REST endpoints (create/join/state/action)
src/components/      Home, Lobby, GameTable, cards, modals
drizzle/0000_init.sql  database schema
tests/               engine tests, service integration tests, Playwright E2E
```

## Limitations

* Polling, not push: ~1 s propagation. Fine for card games; not for twitch gameplay.
* No account system: if a player clears their browser storage mid-game they can't reclaim their seat.
* Fan project; UNO® is a trademark of Mattel and this project is not affiliated with Mattel.
