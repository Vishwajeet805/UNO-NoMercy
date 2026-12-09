import posthog from 'posthog-js';

const projectToken = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const apiHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;

if (projectToken && apiHost) {
  posthog.init(projectToken, {
    api_host: apiHost,
    defaults: '2026-08-30',
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_exceptions: true,
    person_profiles: 'identified_only',
    // Keep Session Replay off until gameplay performance is re-verified.
    // Replay's DOM observation/masking adds work on an animation-heavy game screen.
    disable_session_recording: true,
  });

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

    // The game polls this endpoint once per second per player. Recording every
    // poll creates high-volume analytics without useful per-action insight.
    if (detail.method === 'GET' && detail.path.endsWith('/state') && detail.durationMs < 250) return;

    posthog.capture('uno_api_request', {
      route: detail.path,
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
    });
  });

  window.addEventListener('uno:game-action-metric', (event: Event) => {
    const detail = (event as CustomEvent<{
      actionType: string;
      durationMs: number;
      ok: boolean;
      status: number;
    }>).detail;

    posthog.capture('uno_game_action', {
      action_type: detail.actionType,
      duration_ms: detail.durationMs,
      success: detail.ok,
      status_code: detail.status,
    });
  });
} else if (process.env.NODE_ENV !== 'production') {
  throw new Error(
    'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured',
  );
}
