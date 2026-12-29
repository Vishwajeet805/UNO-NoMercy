<div align="center">

# UNO No Mercy

### The chaos of UNO. The convenience of playing online.

**A real-time, private-room multiplayer card game for 2–6 players.**

Create a room · Invite your friends · Stack ridiculous penalties · Survive the Mercy rule.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=for-the-badge&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://neon.tech/)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-black?style=for-the-badge&logo=vercel)](https://vercel.com/)

</div>

---

## 🃏 About the game

UNO No Mercy is a browser-based multiplayer implementation of the extra-chaotic UNO No Mercy ruleset. Play with **2 to 6 people** in a private room. No account creation, no app installation, and no complicated setup: one player creates a room and shares its invite link.

This project focuses on more than just putting cards on a screen. The game rules are enforced on the server, each player receives only the information they are allowed to see, and room state is persisted in PostgreSQL so friends can play across separate browsers and devices.

## ✨ Highlights

| Feature | What it does |
| --- | --- |
| 🔗 Private rooms | Create a room with a unique six-character code and share its invite link. |
| 👥 Multiplayer lobby | Support 2–6 players, nickname validation, ready states and host controls. |
| 📱 Easy invitations | Copy the room link or share it through WhatsApp. |
| 🎮 Full game flow | Play rounds, rematches and matches with server-validated actions. |
| 💥 No Mercy cards | Wild Draw 6, Wild Draw 10, Wild Reverse Draw 4, Color Roulette, Discard All and Skip Everyone. |
| 🔥 7–0 rule | Swap hands with a chosen player using 7; rotate every hand using 0. |
| ⚖️ Configurable rules | Host can configure stacking, 7–0, Mercy limit, starting hand, missed-UNO penalty and scoring target. |
| 🏆 Match stats | Track wins, points, games played and Mercy knockouts. |
| 🔊 Game feedback | Card/action animations, sound effects, turn feedback and event notifications. |
| 🖥️ Immersive play | Responsive game table and fullscreen support. |
| 🔄 Rejoin support | Reopen the room link to recover a seat while the room/session remains valid. |

## 📜 Rules at a glance

The implementation follows the UNO Show 'em No Mercy (HWV18) rules reference, with configurable house settings.

- **Match a card** by colour, number or symbol. Wild cards can be played regardless of the active colour.
- **Stack draw penalties** when stacking is enabled: an equal or higher-value draw card can increase the penalty. Otherwise, take the accumulated cards and lose the turn.
- **Draw when you cannot play.** The game enforces the current turn and playable-card rules.
- **Skip Everyone** gives the player another turn.
- **Reverse** changes direction; in a two-player game it acts as a Skip.
- **Wild Reverse Draw 4** reverses direction and applies a four-card penalty.
- **Color Roulette** makes the affected player choose a colour and draw until that colour appears. Wild cards do not satisfy the chosen colour.
- **Discard All** removes every card of the matching colour from your hand.
- **7–0 rule:** a 7 swaps your hand with a chosen player; a 0 rotates all hands in the direction of play. The host can disable this rule.
- **Mercy rule:** reaching the configured hand-size limit knocks a player out. The default is 25 cards.
- **UNO call:** a player with one card left must call UNO; if caught before the next player acts, the configured penalty applies.
- **Win:** empty your hand first or be the last player remaining. Optional match scoring is also available.

### Special cards

<details>
<summary><strong>See the No Mercy card effects</strong></summary>

| Card | Effect |
| --- | --- |
| Draw 2 / Draw 4 | Adds to the draw penalty. |
| Wild Reverse Draw 4 | Reverses play and applies +4. |
| Wild Draw 6 / Wild Draw 10 | Choose a colour and apply a large draw penalty. |
| Color Roulette | The affected player chooses a colour and draws until it appears. |
| Discard All | Discard all cards of the same colour from your hand. |
| Skip Everyone | All other players are skipped; you play again. |
| 7 | Swap hands with a chosen player. |
| 0 | Rotate all players' hands in the direction of play. |

</details>

## 🧠 Architecture

The application uses a **server-authoritative game model**. The browser sends an action request; the server validates it against the current game state and rules engine, persists the result, and returns the requesting player's updated view.

~~~text
┌──────────────────────┐
│   Browser clients    │
│  Lobby / Game table  │
└──────────┬───────────┘
           │ HTTP actions + state polling
           ▼
┌──────────────────────┐
│   Next.js API routes │
│ Auth · Validation    │
│ Room & game actions  │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│   Game service       │
│ Server-side rules    │
│ Turn / action checks │
└──────────┬───────────┘
           │
           ▼
┌──────────────────────┐
│ Neon PostgreSQL      │
│ Rooms · Players      │
│ Game state · History │
└──────────────────────┘
~~~

### How multiplayer state stays in sync

This project uses **PostgreSQL-backed state with short polling**, rather than maintaining WebSocket connections from Vercel serverless functions.

1. The authoritative game state is stored on the server in the database. Hands and the draw pile are not sent as shared room state.
2. Each room has a revision number that changes when its state changes.
3. Clients poll the room state approximately once per second while the page is visible; polling backs off while the tab is hidden.
4. A player's own action receives the updated authoritative view in its HTTP response, so the acting player does not need to wait for the next poll.
5. The client avoids starting a competing state poll while its own action is in flight.

This is a deliberate trade-off for a turn-based card game: straightforward deployment and durable shared state without operating a separate WebSocket service. It is not a claim of sub-second end-to-end latency under every network condition.

## 🔐 Security and data handling

- **Server-side rule enforcement:** the client submits an intended action; the server checks whether it is legal for that player and turn.
- **Private player hands:** a player's response contains their own hand and permitted public information, not opponents' private cards or the draw pile.
- **Secret player tokens:** the browser holds the player token; the database stores its SHA-256 hash rather than the raw token.
- **Validated input:** room actions and user input are validated before being applied.
- **Nickname uniqueness:** active nicknames are unique within a room, case-insensitively.
- **Room lifecycle:** inactive rooms are eligible for expiry and cleanup after 24 hours.
- **No account requirement:** identity is room/session based. Clearing browser storage can mean losing access to that seat.

## 🧰 Tech stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js App Router |
| Language | TypeScript |
| UI | React, Tailwind CSS |
| Database | Neon PostgreSQL |
| Database access | Drizzle ORM |
| Validation | Zod |
| Analytics | PostHog |
| Hosting | Vercel |
| Testing | Node test runner / tsx, PostgreSQL integration tests and Playwright browser tests |

## 🚀 Run locally

### Prerequisites

- Node.js (use a current version compatible with the project's Next.js release)
- npm
- A PostgreSQL database (Neon is used for the hosted setup)

### 1. Clone the repository

~~~bash
git clone https://github.com/Vishwajeet805/UNO-NoMercy.git
cd UNO-NoMercy
~~~

### 2. Install dependencies

~~~bash
npm install
~~~

### 3. Configure environment variables

Copy the example file:

~~~bash
cp .env.example .env.local
~~~

Add your database connection string and, optionally, your PostHog project settings:

~~~env
DATABASE_URL=postgres://USER:PASSWORD@HOST/DB?sslmode=require

# Optional: PostHog project analytics
NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN=
NEXT_PUBLIC_POSTHOG_HOST=https://us.i.posthog.com
~~~

For Neon, use the pooled connection string (the hostname normally includes -pooler) and keep sslmode=require.

### 4. Create the database tables

~~~bash
npm run db:migrate
~~~

Run migrations against the same database configured in DATABASE_URL.

### 5. Start the development server

~~~bash
npm run dev
~~~

Open [http://localhost:3000](http://localhost:3000).

## 🧪 Tests and quality checks

~~~bash
# Rules-engine tests and simulations
npm test

# TypeScript validation
npm run typecheck

# Production build
npm run build
~~~

The isolated multiplayer integration workflow runs the schema migration and service tests against a temporary PostgreSQL 16 service on every PR to main. For local service testing, use an empty disposable PostgreSQL database called `uno_test` on localhost, configure `DATABASE_URL` to point to that database, and set `UNO_TEST_DB=1` before running:

```bash
node --import tsx scripts/migrate.ts
node --import tsx tests/service.test.ts
```

The service suite creates, backdates and expires test rooms; it refuses non-local or non-test database targets. Never point it at a production database. Browser tests require their Playwright setup.

## ☁️ Deployment

The application is configured for Vercel and uses Neon PostgreSQL for persistent game data.

1. Import the repository into Vercel.
2. Provision or connect a PostgreSQL database.
3. Add DATABASE_URL to the relevant Vercel environments.
4. Run npm run db:migrate against the production database before serving the application.
5. Deploy the project.

The current vercel.json configures the Vercel function region as sin1 (Singapore). Keep the application region and database region reasonably close to reduce network round trips.

## 🗂️ Project structure

~~~text
UNO-NoMercy/
├── src/
│   ├── app/              # Next.js pages and API routes
│   ├── components/       # Lobby, game table, cards and UI
│   └── lib/
│       ├── engine/       # Game types and rules engine
│       ├── service.ts    # Room, player and game operations
│       └── ...           # Client, API types, sound and utilities
├── drizzle/
│   └── 0000_init.sql     # PostgreSQL schema
├── scripts/              # Database migration utilities
├── tests/                # Engine, service and browser tests
├── .env.example
├── package.json
└── README.md
~~~

## 🧭 Current limitations

- State synchronization uses polling, not WebSocket push.
- A player who clears browser storage may lose their room session.
- The app requires a reachable application server and database.
- UNO® is a trademark of Mattel. This is an independent fan project and is not affiliated with, endorsed by, or sponsored by Mattel.

## 🛣️ Possible next steps

Ideas for future development include richer match history, optional player accounts and cross-device seat recovery, further latency instrumentation, and expanded automated browser coverage. These are ideas, not promises about a release schedule.

## 🤝 Contributing

Bug reports, thoughtful suggestions and pull requests are welcome.

1. Open an issue describing the problem or proposed improvement.
2. Keep changes focused and explain the reason behind them.
3. Run the relevant tests, typecheck and production build.
4. Include reproduction steps for gameplay or synchronization bugs.

## 📄 License

No license file is currently present in this repository. Until an open-source license is added, the source code is not granted general permission for reuse, redistribution or modification.

---

<div align="center">

**Built for friends, competitive turns, and absolutely zero mercy.** 🃏

</div>
