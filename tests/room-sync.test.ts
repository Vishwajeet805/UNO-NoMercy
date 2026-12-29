import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FULL_REFRESH_MS, RoomSync, pollDelay } from '../src/lib/room-sync';
import type { RoomView, StateResponse } from '../src/lib/api-types';

const view = (rev: number, idleMs = 0) => ({ rev, idleMs } as RoomView);
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function fixture() {
  let now = 0, hidden = false, keepGoing = true, healthy = 0, failures = 0;
  const requests: { rev: number | null; force: boolean; signal: AbortSignal; resolve: (value: StateResponse) => void; reject: (err: unknown) => void }[] = [];
  const timers = new Map<number, { job: () => void; delay: number }>();
  let nextId = 0;
  const published: RoomView[] = [];
  const sync = new RoomSync({
    read: (rev, force, signal) => new Promise((resolve, reject) => requests.push({ rev, force, signal, resolve, reject })),
    hidden: () => hidden,
    now: () => now,
    onView: v => published.push(v),
    onHealthy: () => { healthy++; },
    onFailure: () => { failures++; return keepGoing; },
    schedule: (job, delay) => { timers.set(++nextId, { job, delay }); return nextId as unknown as ReturnType<typeof setTimeout>; },
    cancel: id => { timers.delete(id as unknown as number); },
  });
  async function advance() {
    assert.equal(timers.size, 1);
    const [id, timer] = [...timers][0];
    timers.delete(id);
    now += timer.delay;
    timer.job();
    await flush();
    return timer.delay;
  }
  return { sync, requests, timers, published, advance,
    setHidden: (v: boolean) => { hidden = v; },
    setNow: (v: number) => { now = v; },
    terminal: () => { keepGoing = false; },
    counts: () => ({ healthy, failures }),
  };
}

test('same-revision force refresh publishes presence/idle and resets full-refresh clock', async () => {
  const f = fixture();
  f.sync.wake();
  assert.equal(f.requests[0].force, true);
  f.requests[0].resolve({ view: view(5) }); await flush();
  await f.advance();
  assert.equal(f.requests[1].rev, 5);
  assert.equal(f.requests[1].force, false);
  f.requests[1].resolve({ unchanged: true, rev: 5 }); await flush();
  f.setNow(FULL_REFRESH_MS);
  await f.advance();
  assert.equal(f.requests[2].force, true);
  f.requests[2].resolve({ view: view(5, 23_000) }); await flush();
  assert.equal(f.published.at(-1)?.idleMs, 23_000);
  await f.advance();
  assert.equal(f.requests[3].force, false);
  f.sync.stop();
});

test('late poll cannot overwrite a completed mutation or expire its session', async () => {
  const f = fixture(); f.sync.wake();
  f.sync.pause();
  assert.equal(f.requests[0].signal.aborted, true);
  assert.equal(f.sync.accept(view(12)), true);
  f.sync.resume();
  f.requests[0].reject(new Error('stale unauthorized'));
  await flush();
  assert.equal(f.counts().failures, 0);
  f.requests[1].resolve({ view: view(11) }); await flush();
  assert.deepEqual(f.published.map(v => v.rev), [12]);
  f.sync.stop();
});

test('visibility/online wake cancels pending request, forces fresh view; pause defers wake', async () => {
  const f = fixture(); f.sync.wake();
  f.sync.wake();
  assert.equal(f.requests[0].signal.aborted, true);
  f.requests[0].resolve({ view: view(1) });
  f.requests[1].resolve({ view: view(2) }); await flush();
  assert.deepEqual(f.published.map(v => v.rev), [2]);
  f.sync.pause(); f.sync.wake();
  assert.equal(f.requests.length, 2);
  f.sync.resume();
  assert.equal(f.requests[2].force, true);
  f.sync.stop();
});

test('failure backoff, forced recovery, hidden-tab throttle, and terminal stop', async () => {
  const f = fixture(); f.sync.wake();
  f.requests[0].reject(new Error('network')); await flush();
  assert.equal(await f.advance(), pollDelay(false, 1));
  assert.equal(f.requests[1].force, true);
  f.requests[1].reject(new Error('network')); await flush();
  assert.equal(await f.advance(), pollDelay(false, 2));
  f.setHidden(true);
  f.requests[2].resolve({ view: view(3) }); await flush();
  assert.equal(await f.advance(), 4_000);
  f.terminal();
  f.requests[3].reject(new Error('removed')); await flush();
  assert.equal(f.timers.size, 0);
  f.sync.wake();
  assert.equal(f.requests.length, 4);
  assert.equal(pollDelay(true, 99), 12_000);
});

test('cleanup aborts in-flight work without publishing or scheduling', async () => {
  const f = fixture(); f.sync.wake(); f.sync.stop();
  assert.equal(f.requests[0].signal.aborted, true);
  f.requests[0].resolve({ view: view(7) }); await flush();
  assert.deepEqual(f.published, []);
  assert.equal(f.timers.size, 0);
  assert.equal(f.sync.accept(view(8)), false);
});
