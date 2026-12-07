# Datadog monitoring setup

UNO No Mercy has optional Datadog Browser RUM instrumentation. It is deliberately disabled until all three public RUM settings are configured, so adding the code does not affect players or send data to an unconfigured account.

## 1. Create a Browser RUM application

1. Sign in to Datadog.
2. Open **Digital Experience → Performance Summary** and create a **Browser RUM** application. Choose **Next.js** if it is offered, otherwise choose **React**.
3. Copy the **Application ID** and **Client Token**. Do not use or expose a Datadog API key in browser code.
4. Note your Datadog site (for example, `datadoghq.com` or `datadoghq.eu`).

## 2. Configure Vercel Preview first

In the Vercel project **Settings → Environment Variables**, add these for **Preview** (and scope the preview variable to branch `fix/uno-latency-investigation` if you want to keep it isolated):

- `NEXT_PUBLIC_DD_APPLICATION_ID` — Browser RUM Application ID
- `NEXT_PUBLIC_DD_CLIENT_TOKEN` — Browser RUM Client Token
- `NEXT_PUBLIC_DD_SITE` — Datadog site, such as `datadoghq.com`

Redeploy the preview after adding the variables. The Browser SDK loads asynchronously, uses a 25% session sample rate, keeps Session Replay disabled, and does not enable automatic click capture. It records the existing UNO API timing events, including the server `Server-Timing` breakdown, and game-action timing events. Room codes are normalized out of route names.

## 3. Enable backend logs and traces (recommended)

The browser SDK measures player-side experience; it does not instrument Vercel Functions or Neon by itself. For backend logs, Vercel Function metrics, and trace drains, install the official **Datadog integration from the Vercel Marketplace** and select the UNO No Mercy Vercel project. Configure the Datadog integration's Log Drain and Trace Drain in Datadog. Vercel Log Drains and Trace Drains may incur Vercel usage charges; review the displayed billing before enabling them.

The Marketplace integration provisions server-side `DD_API_KEY` and `DD_SITE` settings. Keep the API key server-side only. Do not create a `NEXT_PUBLIC_DD_API_KEY` variable.

## 4. Verify

1. Open the Preview deployment with Datadog RUM settings configured.
2. Play several turns, including a normal card, a draw, and special cards (0/7).
3. In Datadog **RUM Explorer**, filter service `uno-no-mercy-web` and inspect `uno_api_request` actions.
4. Compare `duration_ms` with `server_duration_ms` and the individual `action_*_ms` timings. A high client duration with low server timings points to network/browser time; high lock/save timings point to database contention or write latency.
5. Verify that ordinary fast `GET /state` polls are sampled out and that Session Replay remains disabled.

## Important scope

This change only adds optional Browser RUM instrumentation. Backend APM/log ingestion through Vercel's Marketplace integration still requires connecting the Datadog account and explicitly enabling its drains. No production Vercel environment variables are changed by this code change.
