import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ApiError } from './service';

export const noStore = { 'Cache-Control': 'no-store, max-age=0' };

export function json(data: unknown, status = 200, extraHeaders?: HeadersInit) {
  const headers = new Headers(noStore);
  new Headers(extraHeaders).forEach((value, key) => headers.set(key, value));
  return NextResponse.json(data, { status, headers });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  const startedAt = performance.now();
  try {
    const response = await fn();
    const headers = new Headers(response.headers);
    headers.set('Server-Timing', [headers.get('Server-Timing'), `app;dur=${(performance.now() - startedAt).toFixed(1)}`].filter(Boolean).join(', '));
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (e) {
    const response = e instanceof ApiError
      ? json({ error: e.message }, e.status)
      : e instanceof ZodError
        ? json({ error: e.issues[0]?.message ?? 'Invalid input.' }, 400)
        : (console.error('API error', e), json({ error: 'Something went wrong. Please try again.' }, 500));
    const headers = new Headers(response.headers);
    headers.set('Server-Timing', [headers.get('Server-Timing'), `app;dur=${(performance.now() - startedAt).toFixed(1)}`].filter(Boolean).join(', '));
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

export const tokenFrom = (req: Request) => req.headers.get('x-player-token');

export async function bodyOf(req: Request): Promise<unknown> {
  const text = await req.text();
  if (text.length > 4000) throw new ApiError(413, 'Request too large.');
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new ApiError(400, 'Invalid JSON.');
  }
}
