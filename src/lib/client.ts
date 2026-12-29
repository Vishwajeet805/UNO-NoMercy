'use client';

export interface Session {
  token: string;
  playerId: string;
  nickname: string;
}

const key = (code: string) => `uno:session:${code.toUpperCase()}`;

export function loadSession(code: string): Session | null {
  try {
    const raw = localStorage.getItem(key(code));
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}
export function saveSession(code: string, s: Session) {
  try {
    localStorage.setItem(key(code), JSON.stringify(s));
    localStorage.setItem('uno:nick', s.nickname);
  } catch {}
}
export function clearSession(code: string) {
  try {
    localStorage.removeItem(key(code));
  } catch {}
}
export function savedNick(): string {
  try {
    return localStorage.getItem('uno:nick') ?? '';
  } catch {
    return '';
  }
}

export class ApiFail extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function metricPath(path: string) {
  return path.split('?')[0].replace(/\/api\/rooms\/[^/]+/g, '/api/rooms/[room]');
}

function reportApiMetric(detail: { path: string; method: string; durationMs: number; serverDurationMs: number | null; serverTimings: Record<string, number>; status: number; ok: boolean }) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('uno:api-metric', { detail }));
  if (process.env.NODE_ENV !== 'production') console.debug('[UNO API]', detail);
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string; signal?: AbortSignal; timeoutMs?: number } = {}): Promise<T> {
  const startedAt = performance.now();
  const method = opts.method ?? (opts.body ? 'POST' : 'GET');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (opts.signal?.aborted) abort();
  else opts.signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, opts.timeoutMs ?? (method === 'GET' ? 12_000 : 20_000));
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { 'content-type': 'application/json', ...(opts.token ? { 'x-player-token': opts.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', abort);
    reportApiMetric({ path: metricPath(path), method, durationMs: Math.round((performance.now() - startedAt) * 10) / 10, serverDurationMs: null, serverTimings: {}, status: 0, ok: false });
    throw new ApiFail(0, 'Network problem — retrying…');
  }
  const timingHeader = res.headers.get('server-timing') ?? '';
  const serverTimings = Object.fromEntries(
    [...timingHeader.matchAll(/([a-z_]+);dur=([\d.]+)/g)].map((match) => [match[1], Number(match[2])]),
  );
  const serverDurationMs = serverTimings.app ?? null;
  let data: unknown = null;
  try {
    // Include response-body transfer and JSON decoding in the browser duration.
    // Measuring only until response headers under-reports the time callers wait.
    data = await res.json();
  } catch {
    if (res.ok) {
      reportApiMetric({ path: metricPath(path), method, durationMs: Math.round((performance.now() - startedAt) * 10) / 10, serverDurationMs, serverTimings, status: 0, ok: false });
      throw new ApiFail(0, 'Could not read the server response.');
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', abort);
  }
  const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
  reportApiMetric({ path: metricPath(path), method, durationMs, serverDurationMs, serverTimings, status: res.status, ok: res.ok });
  if (!res.ok) throw new ApiFail(res.status, (data as { error?: string })?.error ?? `Request failed (${res.status})`);
  return data as T;
}
