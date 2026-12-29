import assert from 'node:assert/strict';
import { ApiError, act, createRoom, getRoomInfo, getState, joinRoom } from '../src/lib/service';
import { getDb, schema } from '../src/lib/db';
import { and, eq, sql } from 'drizzle-orm';
import { newGame, canPlay, totalCards, type GameState } from '../src/lib/engine/engine';
import type { Settings } from '../src/lib/engine/types';
import type { RoomView } from '../src/lib/api-types';

// This suite performs destructive fixture updates and expiration checks.
const dbUrl = new URL(process.env.DATABASE_URL ?? 'postgres://invalid/invalid');
assert.ok(process.env.UNO_TEST_DB === '1' &&
  ['postgres:', 'postgresql:'].includes(dbUrl.protocol) &&
  ['localhost', '127.0.0.1', '[::1]'].includes(dbUrl.hostname) &&
  dbUrl.pathname === '/uno_test',
  'Service tests require UNO_TEST_DB=1 and a disposable local uno_test database.');

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
async function waitFor(check: () => boolean | Promise<boolean>, label: string) {
  const until = Date.now() + 5_000;
  do { if (await check()) return; await sleep(30); } while (Date.now() < until);
  assert.fail('Timed out: ' + label);
}
type Member = { code: string; token: string; playerId: string };
async function room(names: string[]) {
  const host = await createRoom(names[0]);
  const members: Member[] = [host];
  for (const name of names.slice(1)) members.push(await joinRoom(host.code, name));
  return { host, members };
}
async function setGame(code: string, state: GameState) {
  assert.equal(totalCards(state), 168, 'fixture must preserve the deck');
  const db = getDb();
  await db.update(schema.games).set({ state }).where(and(eq(schema.games.roomCode, code), eq(schema.games.status, 'active')));
}
async function loadGame(code: string) {
  const [game] = await getDb().select().from(schema.games).where(and(eq(schema.games.roomCode, code), eq(schema.games.status, 'active')));
  assert.ok(game);
  return game.state as GameState;
}
const seeded = (seed:number) => (n:number) => { seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed%n; };
async function setupGame(host: Member, members: Member[], settings: Settings) {
  const roster = (await view(host.code, host.token)).players;
  const state = newGame({players:roster.map(p=>({id:p.id,name:p.nickname})),settings,rng:seeded(734)});
  await setGame(host.code,state);
  assert.equal(state.players.length,members.length);
  return state;
}
function playableCard(state:GameState) {
  const player = state.players[state.cur];
  let card = player.hand.find(c=>canPlay(state,c));
  if (!card) {
    const idx=state.draw.findIndex(c=>canPlay(state,c));
    assert.ok(idx>=0);
    card=state.draw[idx];
    state.draw[idx]=player.hand[0];
    player.hand[0]=card;
  }
  return card;
}
async function waitingOnRoomLock() {
  const r=await getDb().execute(sql`select count(*)::int as n from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and wait_event_type='Lock' and query like '%"rooms"%' and query like '%for update%'`);
  return Number(r.rows[0]?.n ?? 0)>0;
}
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
  await rejects(act(host.code, host.token, { type: 'settings', settings: { mercyLimit: 10, handSize: 10 } }), 400);
  ok('host settings persisted + validated');

  // kick
  const kickId = joined[4].value.playerId;
  await act(host.code, host.token, { type: 'kick', playerId: kickId });
  await rejects(getState(host.code, joined[4].value.token, null, true), 401);
  assert.equal((await view(host.code, host.token)).players.length, 5);
  await rejects(joinRoom(host.code, 'alice'), 409);
  ok('host can remove a player; duplicate nickname is rejected even with a free seat');

  // rev / unchanged
  const r1 = await getState(host.code, host.token, null, true);
  const rev = (r1 as { view: RoomView }).view.rev;
  const unchangedTimings:string[] = [];
  const r2 = await getState(host.code, host.token, rev, false, unchangedTimings);
  assert.equal((r2 as { unchanged?: boolean }).unchanged, true);
  assert.ok(!unchangedTimings.some(t=>t.startsWith('state_rev_check;')), 'lobby unchanged poll avoids second room query');
  await act(host.code, tokens[1], { type: 'ready', ready: true });
  const r3 = await getState(host.code, host.token, rev, false);
  assert.ok(!(r3 as { unchanged?: boolean }).unchanged);
  ok('polling: unchanged when rev matches, full state after any change');

  // start
  const alive = [host, ...joined.slice(0, 4).map((j) => j.value)];
  await act(host.code, host.token, { type: 'start' });
  const seededGame=await setupGame(host,alive,(await view(host.code,host.token)).settings);
  const first=playableCard(seededGame);
  await setGame(host.code,seededGame);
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

  // A duplicate submission for the exact same card is serialized by the
  // room lock; a second legal move by the next player is not forbidden.
  const firstPlayer=alive.find(p=>p.playerId===seededGame.players[seededGame.cur].id)!;
  const duplicate={type:'play',cardId:first.id,color:'blue',target:alive.find(p=>p.playerId!==firstPlayer.playerId)!.playerId};
  const simultaneous=await Promise.allSettled([act(host.code,firstPlayer.token,duplicate),act(host.code,firstPlayer.token,duplicate)]);
  assert.equal(simultaneous.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(simultaneous.filter(x=>x.status==='rejected').length,1);
  const stored=await loadGame(host.code);
  assert.equal(totalCards(stored),168);
  assert.equal(stored.events.filter(e=>e.type==='play'&&e.card?.id===first.id).length,1);
  ok('simultaneous duplicate card submissions: exactly one accepted');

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
  assert.ok(moves > 0 && illegal === moves);
  ok(`${moves} real turns played through the API; ${illegal} out-of-turn attempts rejected`);

  // reconnect = same token returns the same identity & hand
  const again = await view(host.code, alive[2].token);
  assert.equal(again.me.id, alive[2].playerId);
  ok('reconnect with the stored token restores identity and hand');

  // Keep lifecycle checks independent of random eliminations in the play test.
  const lifecycle=await room(['Host','Next','Last']);
  const [leader,next,last]=lifecycle.members;
  await act(leader.code,leader.token,{type:'start'});
  await act(leader.code,leader.token,{type:'leave'});
  const afterLeave=await view(leader.code,next.token);
  assert.ok(afterLeave.me.isHost);
  assert.equal(afterLeave.players.length,2);
  await rejects(act(leader.code,leader.token,{type:'forceMove'}),401);
  ok('host leaves mid-game → host role transferred; old token rejected');
  await act(leader.code,next.token,{type:'leave'});
  const fin=await view(leader.code,last.token);
  assert.ok(fin.game!.phase==='over'||fin.game!.phase==='matchOver');
  assert.equal(fin.game!.winner,last.playerId);
  assert.equal(fin.history.length,1);
  assert.equal(fin.players.find(p=>p.id===last.playerId)?.wins,1);
  ok('last player standing wins; history and statistics recorded');

  // Regression: a player authenticated before a kick must be rechecked
  // after the room lock is released and the membership update commits.
  const race=await room(['Keeper','Guest']);
  const guest=race.members[1];
  const timings:string[]=[];
  let queued:Promise<unknown>|undefined;
  await getDb().transaction(async(tx)=>{
    await tx.select().from(schema.rooms).where(eq(schema.rooms.code,race.host.code)).for('update');
    queued=act(race.host.code,guest.token,{type:'ready',ready:true},timings).then(
      value=>({ok:true,value}),error=>({ok:false,error}));
    await waitFor(()=>timings.some(t=>t.startsWith('action_auth;')),'queued guest authenticated');
    await tx.update(schema.players).set({left:true}).where(eq(schema.players.id,guest.playerId));
    await tx.update(schema.rooms).set({rev:sql`${schema.rooms.rev}+1`}).where(eq(schema.rooms.code,race.host.code));
  });
  const outcome=await queued as {ok:boolean;error?:ApiError};
  assert.equal(outcome.ok,false,'a queued removed player cannot mutate room');
  assert.equal(outcome.error?.status,401);
  ok('queued authenticated action is rejected after an intervening kick');

  // new room for rematch/lobby/close flow
  const h2 = await createRoom('Zed');
  const j2 = await joinRoom(h2.code, 'Yan');
  await act(h2.code, h2.token, { type: 'start' });
  await rejects(act(h2.code, h2.token, { type: 'rematch' }), 409);
  await act(h2.code, h2.token, { type: 'backToLobby' });
  assert.equal((await view(h2.code, j2.token)).status, 'lobby');
  await rejects(act(h2.code, h2.token, { type: 'rematch' }), 409);
  await act(h2.code, h2.token, { type: 'start' });
  assert.equal((await view(h2.code, j2.token)).status, 'playing');
  ok('host can restart / return to lobby / start again; abandoned rematch rejected');
  const game=await loadGame(h2.code);
  const winner=game.players[game.cur];
  const lastCard=playableCard(game);
  game.draw.push(...winner.hand.filter(c=>c.id!==lastCard.id));
  winner.hand=[lastCard];
  await setGame(h2.code,game);
  const winningToken=winner.id===h2.playerId?h2.token:j2.token;
  const won=await act(h2.code,winningToken,{type:'play',cardId:lastCard.id,color:'red'});
  assert.equal(won.game?.winner,winner.id);
  assert.equal(won.game?.phase,'over');
  assert.equal((await act(h2.code,h2.token,{type:'rematch'})).game?.phase,'play');
  ok('finished round permits legitimate rematch with same roster');
  await act(h2.code, h2.token, { type: 'close' });
  await rejects(act(h2.code, h2.token, { type: 'start' }), 404);
  await rejects(joinRoom(h2.code, 'Late'), 404);
  ok('host closes the room; further joins/actions refused');

  // AFK auto-play: make current player look stale, backdate the game
  const h3 = await createRoom('Ann');
  const j3 = await joinRoom(h3.code, 'Ben');
  const before = (await act(h3.code, h3.token, { type: 'start' })).game!;
  const db = getDb();
  const curId = before.players.find((p) => p.isCurrent)!.id;
  const watcher = curId === h3.playerId ? j3 : h3;
  await db.update(schema.players).set({lastSeen:sql`now() - interval '2 minutes'`}).where(eq(schema.players.id,curId));
  await db.update(schema.games).set({updatedAt:sql`now() - interval '2 minutes'`}).where(eq(schema.games.roomCode,h3.code));
  const after = await view(h3.code, watcher.token);
  assert.ok(after.game!.turn !== before.turn || after.game!.events.length > before.events.length, 'AFK player was auto-played');
  ok('disconnected current player is auto-played so the table never stalls');

  // Reconnect race: auto-play observes a stale player before obtaining the
  // room lock. Refreshing that player's heartbeat before release must cancel it.
  const afkRace=await room(['Watch','Return']);
  const initial=(await act(afkRace.host.code,afkRace.host.token,{type:'start'})).game!;
  const current=initial.players.find(p=>p.isCurrent)!.id;
  const observer=afkRace.members.find(p=>p.playerId!==current)!;
  await db.update(schema.players).set({lastSeen:sql`now() - interval '2 minutes'`}).where(eq(schema.players.id,current));
  await db.update(schema.games).set({updatedAt:sql`now() - interval '2 minutes'`}).where(eq(schema.games.roomCode,afkRace.host.code));
  let pendingView:Promise<RoomView>|undefined;
  await db.transaction(async tx=>{
    await tx.select().from(schema.rooms).where(eq(schema.rooms.code,afkRace.host.code)).for('update');
    pendingView=view(afkRace.host.code,observer.token);
    await waitFor(waitingOnRoomLock,'AFK action waiting for room lock');
    await tx.update(schema.players).set({lastSeen:sql`now()`}).where(eq(schema.players.id,current));
  });
  const returned=await pendingView!;
  assert.equal(returned.game!.turn,initial.turn);
  assert.deepEqual(returned.game!.events,initial.events);
  ok('reconnect while AFK action is queued prevents unwanted auto-play');

  // cleanup expired rooms
  await db.update(schema.rooms).set({lastActivity:sql`now() - interval '3 days'`}).where(eq(schema.rooms.code,h3.code));
  await createRoom('Trigger');
  await waitFor(async()=>!(await db.select().from(schema.rooms).where(eq(schema.rooms.code,h3.code))).length,'expired room cleanup');
  ok('inactive rooms are expired and cleaned up (cascades)');
  console.log('\nservice tests passed');
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
