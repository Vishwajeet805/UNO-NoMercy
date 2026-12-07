import * as Sentry from '@sentry/nextjs';
import posthog from 'posthog-js';

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const apiHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
const sentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

if (projectToken && apiHost) {
  posthog.init(projectToken, {
    api_host: apiHost,
    defaults: '2026-08-30',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_exceptions: true,
    person_profiles: 'identified_only',
    disable_session_recording: true,
  });
}

Sentry.init({
  dsn: sentryDsn,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV || process.env.NODE_ENV,
  // Keep production tracing sampled to control event volume while retaining
  // enough transactions to diagnose intermittent slow turns.
  tracesSampleRate: process.env.NODE_ENV === 'development' ? 1 : 0.15,
  sendDefaultPii: false,
  // Session Replay is intentionally disabled for this real-time card game.
  integrations: [],
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

function reportToSentry(
  name: string,
  level: 'info' | 'warning' | 'error',
  context: Record<string, unknown>,
) {
  if (!sentryDsn) return;

  Sentry.addBreadcrumb({
    category: 'uno.performance',
    message: name,
    level,
    data: context,
  });

  const duration = typeof context.duration_ms === 'number' ? context.duration_ms : 0;
  const failed = context.success === false;
  if (failed || duration >= 750) {
    Sentry.withScope((scope) => {
      scope.setLevel(failed ? 'error' : 'warning');
      scope.setTag('uno.performance_event', name);
      if (typeof context.route === 'string') scope.setTag('uno.route', context.route);
      if (typeof context.action_type === 'string') scope.setTag('uno.action_type', context.action_type);
      scope.setContext('uno_timing', context);
      Sentry.captureMessage(failed ? `UNO ${name} failed` : `Slow UNO ${name}`);
    });
  }
}

if ((projectToken && apiHost) || sentryDsn) {
  window.addEventListener('uno:api-metric', (event: Event) => {
    const detail = (event as CustomEvent<{
      path: string;
      method: string;
      durationMs: number;
      serverDurationMs: number | null;
      serverTimings: Record<string, number>;
      status: number;
      ok: boolean;
    }>).detail;

    // This endpoint is polled frequently; ignore fast polls to reduce noise.
    if (detail.method === 'GET' && detail.path.endsWith('/state') && detail.durationMs < 250) return;

    const route = detail.path.replace(/\/api\/rooms\/[^/]+/, '/api/rooms/:code');
    const context = {
      route,
      method: detail.method,
      duration_ms: detail.durationMs,
      server_duration_ms: detail.serverDurationMs,
      server_timing: detail.serverTimings,
      action_room_lock_ms: detail.serverTimings.action_room_lock,
      action_game_lock_ms: detail.serverTimings.action_game_lock,
      action_game_save_ms: detail.serverTimings.action_game_save,
      action_transaction_ms: detail.serverTimings.action_transaction,
      action_load_view_ms: detail.serverTimings.action_load_view,
      view_room_ms: detail.serverTimings.view_room,
      view_players_ms: detail.serverTimings.view_players,
      view_game_ms: detail.serverTimings.view_game,
      view_history_ms: detail.serverTimings.view_history,
      state_afk_ms: detail.serverTimings.state_afk,
      status_code: detail.status,
      success: detail.ok,
    };

    reportToSentry('uno_api_request', detail.ok ? 'info' : 'error', context);
    if (projectToken && apiHost) posthog.capture('uno_api_request', context);
  });

  window.addEventListener('uno:game-action-metric', (event: Event) => {
    const detail = (event as CustomEvent<{
      actionType: string;
      durationMs: number;
      ok: boolean;
      status: number;
    }>).detail;

    const context = {
      action_type: detail.actionType,
      duration_ms: detail.durationMs,
      success: detail.ok,
      status_code: detail.status,
    };

    reportToSentry('uno_game_action', detail.ok ? 'info' : 'error', context);
    if (projectToken && apiHost) posthog.capture('uno_game_action', context);
  });
}
