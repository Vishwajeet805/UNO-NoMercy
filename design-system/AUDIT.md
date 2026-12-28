# Audit and implementation scope
Baseline: 48 tracked repository files inspected, including frontend, API handlers, DB schema/migrations, engine, service, analytics instrumentation, and existing tests. Next.js App Router, React/TypeScript, Tailwind CSS and Drizzle/PostgreSQL. Browser localStorage stores per-room session token; server remains authoritative, polling revision and actions update views.

## Route map and preserved journeys
- `/`: nickname → create room; invite code lookup → room; rules.
- `/room/[code]`: join gate → lobby → live table → round/match result → rematch or lobby. Reconnect/removed/closed/expired branches.
- `/api/rooms`, `/api/rooms/[code]`, `/api/rooms/[code]/join`, `/api/rooms/[code]/state`, `/api/rooms/[code]/action`: untouched.
- `/_not-found`, generated fallback: previously framework default, now branded. Runtime error boundary now branded.
- No separate signup, login, settings route or admin dashboard exists. Guest identity and token authorization unchanged.

## Original issues and corresponding work
- Conflicting layout rules and fixed-height table + seat overlap risks → responsive game-stage, measured layout breakpoints, scrollable hand and stable action zones.
- Excessive glow/pulsing, modal fullscreen request and effects → calm, flat comic visual system, optional non-blocking fullscreen, reduced motion.
- Existing card visuals and emoji-heavy buttons → original geometric card language, SVG controls, text + color encoding.
- Color-only status and tiny icon targets → explicit status labels, named 44px controls, focus rings.
- Unlabeled/transient interaction states → associated labels/errors, busy state, retry/connection messaging; native dialogs with focus handling.
- Lobby hierarchy and readiness scattered → invite panel, six seat list, settings and real stats.
- Limited initial network-failure handling → distinct missing room versus network failure and initial poll feedback.
- Framework default error page → shared branded status pattern.

## Functional safety
No changes to API handlers, engine or service logic, DB schema, authentication/token mechanism, sound implementation, analytics or dependencies. No deploy/push. Test fixtures are isolated to the test script, not production code. All actual gameplay receives existing RoomView and uses existing act() calls.
