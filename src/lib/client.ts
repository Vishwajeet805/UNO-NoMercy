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

export async function api<T>(path: string, opts: { method?: string; body?: unknown; token?: string } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body ? 'POST' : 'GET'),
      headers: { 'content-type': 'application/json', ...(opts.token ? { 'x-player-token': opts.token } : {}) },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiFail(0, 'Network problem — retrying…');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {}
  if (!res.ok) throw new ApiFail(res.status, (data as { error?: string })?.error ?? `Request failed (${res.status})`);
  return data as T;
}
