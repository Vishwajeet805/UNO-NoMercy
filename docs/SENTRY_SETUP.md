# Sentry monitoring setup

UNO No Mercy uses the official `@sentry/nextjs` SDK for browser and server-side error monitoring and performance tracing. The integration is inactive until a Sentry DSN is configured.

## 1. Create a Sentry project

1. Sign in to Sentry and create a project for **Next.js**.
2. Copy the project DSN.
3. Note the Sentry organization slug and project slug.

## 2. Configure Vercel Preview first

In the Vercel project **Settings → Environment Variables**, add these for **Preview** (scope them to `fix/uno-latency-investigation` if desired):

- `NEXT_PUBLIC_SENTRY_DSN` — the project DSN (browser)
- `SENTRY_DSN` — the same project DSN (server)
- `SENTRY_ORG` — organization slug
- `SENTRY_PROJECT` — project slug
- `SENTRY_AUTH_TOKEN` — optional token used only to upload source maps during builds

Redeploy the Preview deployment after adding variables. Keep `SENTRY_AUTH_TOKEN` server-side; never use a `NEXT_PUBLIC_` prefix for it.

## 3. What is instrumented

- Browser and Next.js route/navigation performance tracing (15% production sample; 100% in development).
- Server and Edge runtime error capture.
- Existing UNO API timing breakdowns as Sentry breadcrumbs.
- Failed API requests and API/game actions taking at least 750 ms as Sentry warning/error events with the timing breakdown attached.
- Fast routine `GET /state` polling is excluded when it completes under 250 ms.
- Session Replay and default PII collection remain disabled to reduce overhead and avoid unnecessary player data collection.

The API timing context includes client duration, server duration, room/game lock, save, transaction, view-query timings, HTTP status, and action type where available.

## 4. Verify

1. Open the Preview deployment and play several turns, including normal cards and special 0/7 cards.
2. In Sentry, inspect **Issues** for slow/failed UNO events and **Performance** for sampled browser/server transactions.
3. Compare `duration_ms` with `server_duration_ms` and the individual `action_*_ms` fields. High client duration with low server timings points to network/browser delay; high lock/save timings point to database contention or write latency.
4. Trigger a controlled test error only in Preview if you need to verify error ingestion. Do not introduce test errors into production.

## Important scope

The Sentry code is deployed only through the Preview branch until explicitly merged. No production Vercel environment variables are changed. Source-map upload requires `SENTRY_AUTH_TOKEN`; monitoring can work without it, but stack traces may be less readable.
