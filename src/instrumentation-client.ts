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
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: '*',
    },
  });

  window.addEventListener('uno:api-metric', (event: Event) => {
    const detail = (event as CustomEvent<{
      path: string;
      method: string;
      durationMs: number;
      serverDurationMs: number | null;
      status: number;
      ok: boolean;
    }>).detail;

    posthog.capture('uno_api_request', {
      route: detail.path,
      method: detail.method,
      duration_ms: detail.durationMs,
      server_duration_ms: detail.serverDurationMs,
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
