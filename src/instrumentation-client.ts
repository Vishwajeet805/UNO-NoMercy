import posthog from 'posthog-js';

type DatadogRum = {
  init: (config: {
    applicationId: string;
    clientToken: string;
    site: string;
    service: string;
    env: string;
    sessionSampleRate: number;
    sessionReplaySampleRate: number;
    trackResources: boolean;
    trackLongTasks: boolean;
    trackUserInteractions: boolean;
    defaultPrivacyLevel: 'mask-user-input';
  }) => void;
  onReady: (callback: () => void) => void;
  addAction: (name: string, context?: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    DD_RUM?: DatadogRum;
  }
}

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
}

const datadogApplicationId = process.env.NEXT_PUBLIC_DD_APPLICATION_ID;
const datadogClientToken = process.env.NEXT_PUBLIC_DD_CLIENT_TOKEN;
const datadogSite = process.env.NEXT_PUBLIC_DD_SITE || 'datadoghq.com';

const pendingDatadogActions: Array<{ name: string; context: Record<string, unknown> }> = [];
let datadogReady = false;

function captureDatadogAction(name: string, context: Record<string, unknown>) {
  if (!datadogApplicationId || !datadogClientToken) return;

  if (datadogReady && window.DD_RUM) {
    window.DD_RUM.addAction(name, context);
    return;
  }

  // Keep only a small startup queue in case an action happens before the async SDK loads.
  if (pendingDatadogActions.length < 100) {
    pendingDatadogActions.push({ name, context });
  }
}

if (datadogApplicationId && datadogClientToken) {
  const cdnSiteByDatadogSite: Record<string, string> = {
    'datadoghq.com': 'us1',
    'datadoghq.eu': 'eu1',
    'us3.datadoghq.com': 'us3',
    'us5.datadoghq.com': 'us5',
    'ap1.datadoghq.com': 'ap1',
    'ddog-gov.com': 'us1-fed',
  };
  const cdnSite = process.env.NEXT_PUBLIC_DD_CDN_SITE || cdnSiteByDatadogSite[datadogSite] || 'us1';
  const script = document.createElement('script');
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.src = `https://www.datadoghq-browser-agent.com/${cdnSite}/v7/datadog-rum.js`;
  script.onload = () => {
    window.DD_RUM?.onReady(() => {
      window.DD_RUM?.init({
        applicationId: datadogApplicationId,
        clientToken: datadogClientToken,
        site: datadogSite,
        service: 'uno-no-mercy-web',
        env: process.env.NODE_ENV === 'production' ? 'production' : 'development',
        // Keep overhead and ingestion volume controlled for an animation-heavy game.
        sessionSampleRate: 25,
        sessionReplaySampleRate: 0,
        trackResources: true,
        trackLongTasks: true,
        trackUserInteractions: false,
        defaultPrivacyLevel: 'mask-user-input',
      });
      datadogReady = true;
      for (const action of pendingDatadogActions.splice(0)) {
        window.DD_RUM?.addAction(action.name, action.context);
      }
    });
  };
  document.head.appendChild(script);
}

if ((projectToken && apiHost) || (datadogApplicationId && datadogClientToken)) {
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
    // fast poll creates high-volume analytics without useful per-action insight.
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

    captureDatadogAction('uno_api_request', context);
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

    captureDatadogAction('uno_game_action', context);
    if (projectToken && apiHost) posthog.capture('uno_game_action', context);
  });
}
