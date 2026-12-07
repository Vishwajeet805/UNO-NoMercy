import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { ApiError } from './service';

export const noStore = { 'Cache-Control': 'no-store, max-age=0' };

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: noStore });
}

export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError) return json({ error: e.message }, e.status);
    if (e instanceof ZodError) return json({ error: e.issues[0]?.message ?? 'Invalid input.' }, 400);
    console.error('API error', e);
    return json({ error: 'Something went wrong. Please try again.' }, 500);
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
