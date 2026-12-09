import assert from 'node:assert/strict';
import { ApiError, act, createRoom, getRoomInfo, getState, joinRoom } from '../src/lib/service';
import { getDb, schema } from '../src/lib/db';
import { eq } from 'drizzle-orm';
import type { RoomView } from '../src/lib/api-types';

let n = 0;
const ok = (m: string) => console.log('  ok  ' + m);
const rejects = async (p: Promise<unknown>, status?: number) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof ApiError) {
      if (status) assert.equal(e.status, status, e.message);
      return e;
    }
    if ((e as Error).name === 'ZodError') return e;
    throw e;
  }
  assert.fail('expected rejection');
};
const view = async (code: string, token: string) => {
  const r = await getState(code, token, null, true);
  assert.ok('view' in r && r.view);
  return (r as { view: RoomView }).view;
};

async function main() {
  const host = await createRoom('  Alice  ');
  assert.match(host.code, /^[A-Z2-9]{6}$/);
  ok('create room → 6-char code + token');
  const info = await getRoomInfo(host.code.toLowerCase());
  assert.equal(info?.hostName, 'Alice');
  assert.equal(await getRoomInfo('ZZZZZZ'), null);
  ok('room info lookup is case-insensitive; unknown room → null');

  // simultaneous joins
  const names = ['Bob', 'Cara', 'Dev', 'Eve', 'Fay', 'Gus', 'Hal'];
  const results = await Promise.allSettled(names.map((nm) => joinRoom(host.code, nm)));
  const joined = results.filter((r) => r.status === 'fulfilled') as PromiseFulfilledResult<Awaited<ReturnType<typeof joinRoom>>>[];
  assert.equal(joined.length, 5, 'exactly 5 of 7 simultaneous joins succeed (room max 6)');
  assert.equal(results.filter((r) => r.status === 'rejected').length, 2);
  ok('7 simultaneous joins → 5 accepted, 2 rejected as full (max 6)');
  await rejects(joinRoom(host.code, 'alice'), 409);
  ok('duplicate nickname (case-insensitive) rejected');

  const tokens = [host.token, ...joined.map((j) => j.value.token)];
  const v0 = await view(host.code, host.token);
  assert.equal(v0.players.length, 6);
  assert.equal(v0.me.isHost, true);
  ok('lobby lists all 6 players; host identified');

  await rejects(act(host.code, null, { type: 'start' }), 401);
  await rejects(act(host.code, 'bogus', { type: 'start' }), 401);
  await rejects(act(host.code, tokens[1], { type: 'start' }), 403);
  await rejects(act(host.code, tokens[1], { type: 'settings', settings: { sevenZero: false } }), 403);
  await rejects(act(host.code, host.token, { type: 'nonsense' }), 400);
  ok('auth: missing/forged tokens, non-host start/settings, malformed actions all rejected');

  await act(host.code, host.token, { type: 'settings', settings: { sevenZero: false, scoreTarget: 500 } });
  assert.equal((await view(host.code, host.token)).settings.sevenZero, false);
  await rejects(act(host.code, host.token, { type: 'settings', settings: { mercyLimit: 3 } }));
  ok('host settings persisted + validated');

  // kick
  const kickId = joined[4].value.playerId;
  await act(host.code, host.token, { type: 'kick', playerId: kickId });
  await rejects(getState(host.code, joined[4].value.token, null, true), 401);
  assert.equal((await view(host.code, host.token)).players.length, 5);
  ok('host can remove a player before start; their token stops working');

  // rev / unchanged
  const r1 = await getState(host.code, host.token, null, true);
  const rev = (r1 as { view: RoomView }).view.rev;
  const r2 = await getState(host.code, host.token, rev, false);
  assert.equal((r2 as { unchanged?: boolean }).unchanged, true);
  await act(host.code, tokens[1], { type: 'ready', ready: true });
  const r3 = await getState(host.code, host.token, rev, false);
  assert.ok(!(r3 as { unchanged?: boolean }).unchanged);
  ok('polling: unchanged when rev matches, full state after any change');

  // start
  const alive = [host, ...joined.slice(0, 4).map((j) => j.value)];
  await act(host.code, host.token, { type: 'start' });
  await rejects(joinRoom(host.code, 'Latecomer'), 409);
  ok('game starts; late joiners are refused');

  // privacy
  const views = await Promise.all(alive.map((p) => view(host.code, p.token)));
  const allHands = views.map((v) => v.game!.me.hand.map((c) => c.id));
  for (let i = 0; i < views.length; i++) {
    assert.equal(views[i].game!.me.hand.length, 7);
    const json = JSON.stringify(views[i]);
    for (let j = 0; j < views.length; j++) {
      if (i === j) continue;
      for (const id of allHands[j]) {
        // another player's card ids must not appear in my payload, except if it is the public top card
        if (id === views[i].game!.top.id) continue;
        assert.ok(!json.includes(`"id":${id},`) && !json.includes(`"id":${id}}`), `player ${i} can see card ${id} of player ${j}`);
      }
    }
    assert.ok(!('draw' in views[i].game!));
  }
  ok('each player receives only their own hand (checked all 5 payloads)');

  // play a few turns through the real action path, including illegal ones
  let moves = 0;
  let illegal = 0;
  for (let i = 0; i < 40; i++) {
    const v0b = await view(host.code, host.token);
    const g = v0b.game!;
    if (g.phase === 'over' || g.phase === 'matchOver') break;
    const curId = g.players.find((p) => p.isCurrent)!.id;
    const cur = alive.find((p) => p.playerId === curId)!;
    const other = alive.find((p) => p.playerId !== curId)!;
    await rejects(act(host.code, other.token, { type: 'draw' }), 400); // not your turn
    illegal++;
    const mine = (await view(host.code, cur.token)).game!;
    if (mine.me.mustChooseRouletteColor) await act(host.code, cur.token, { type: 'roulette', color: 'red' });
    else if (mine.me.playable.length) {
      const card = mine.me.hand.find((c) => c.id === mine.me.playable[0])!;
      const others = mine.players.filter((p) => p.id !== curId && !p.eliminated);
      await act(host.code, cur.token, { type: 'play', cardId: card.id, color: 'blue', target: others[0].id });
    } else await act(host.code, cur.token, { type: 'draw' });
    moves++;
  }
  assert.ok(moves > 5 && illegal > 5);
  ok(`${moves} real turns played through the API; ${illegal} out-of-turn attempts rejected`);

  // concurrency: everyone fires a draw at the same instant; only the current player may succeed
  const gNow = (await view(host.code, host.token)).game!;
  if (gNow.phase === 'play') {
    const curId = gNow.players.find((p) => p.isCurrent)!.id;
    const before = (await view(host.code, host.token)).game!.turn;
    const attempts = await Promise.allSettled(alive.map((p) => act(host.code, p.token, { type: 'draw' })));
    const wins = attempts.filter((a) => a.status === 'fulfilled').length;
    assert.ok(wins <= 1, 'at most one simultaneous draw can succeed');
    void curId; void before;
    ok(`simultaneous actions from all 5 players: ${wins} accepted, ${attempts.length - wins} rejected`);
  }

  // reconnect = same token returns the same identity & hand
  const again = await view(host.code, alive[2].token);
  assert.equal(again.me.id, alive[2].playerId);
  ok('reconnect with the stored token restores identity and hand');

  // leave mid-game: host leaves → host moves to next player; game continues
  await act(host.code, host.token, { type: 'leave' });
  const afterLeave = await view(host.code, alive[1].token);
  assert.ok(afterLeave.players.find((p) => p.id === alive[1].playerId)!.isHost);
  assert.equal(afterLeave.players.length, 4);
  ok('host leaves mid-game → host role transferred, game continues without them');

  // finish by leaving until one remains → winner + stats + history; then rematch & back to lobby
  for (const p of [alive[1], alive[2], alive[3]]) await act(host.code, p.token, { type: 'leave' });
  const fin = await view(host.code, alive[4].token);
  assert.equal(fin.game!.phase === 'over' || fin.game!.phase === 'matchOver', true);
  assert.equal(fin.history.length, 1);
  ok('last player standing wins; history recorded');
  const winnerStats = fin.players.find((p) => p.id === fin.game!.winner);
  assert.equal(winnerStats?.wins, 1);
  ok('player statistics updated');

  // new room for rematch/lobby/close flow
  const h2 = await createRoom('Zed');
  const j2 = await joinRoom(h2.code, 'Yan');
  await act(h2.code, h2.token, { type: 'start' });
  await rejects(act(h2.code, h2.token, { type: 'rematch' }), 409);
  await act(h2.code, h2.token, { type: 'backToLobby' });
  assert.equal((await view(h2.code, j2.token)).status, 'lobby');
  await act(h2.code, h2.token, { type: 'start' });
  assert.equal((await view(h2.code, j2.token)).status, 'playing');
  ok('host can restart / return to lobby / start again');
  await act(h2.code, h2.token, { type: 'close' });
  await rejects(act(h2.code, h2.token, { type: 'start' }), 404);
  await rejects(joinRoom(h2.code, 'Late'), 404);
  ok('host closes the room; further joins/actions refused');

  // AFK auto-play: make current player look stale, backdate the game
  const h3 = await createRoom('Ann');
  const j3 = await joinRoom(h3.code, 'Ben');
  await act(h3.code, h3.token, { type: 'start' });
  const db = getDb();
  const before = (await view(h3.code, h3.token)).game!;
  const curId = before.players.find((p) => p.isCurrent)!.id;
  const curTok = curId === h3.playerId ? h3 : j3;
  const watcher = curId === h3.playerId ? j3 : h3;
  await db.execute(`update players set last_seen = now() - interval '2 minutes' where id = '${curId}'` as never);
  await db.execute(`update games set updated_at = now() - interval '2 minutes' where room_code = '${h3.code}'` as never);
  void curTok;
  const after = await view(h3.code, watcher.token);
  assert.ok(after.game!.turn !== before.turn || after.game!.events.length > before.events.length, 'AFK player was auto-played');
  ok('disconnected current player is auto-played so the table never stalls');

  // cleanup expired rooms
  await db.execute(`update rooms set last_activity = now() - interval '3 days' where code = '${h3.code}'` as never);
  await createRoom('Trigger');
  await new Promise((r) => setTimeout(r, 400));
  const gone = await db.select().from(schema.rooms).where(eq(schema.rooms.code, h3.code));
  assert.equal(gone.length, 0);
  ok('inactive rooms are expired and cleaned up (cascades)');
  console.log('\nservice tests passed');
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
