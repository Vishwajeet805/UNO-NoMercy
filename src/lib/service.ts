import { createHash, randomBytes, randomInt } from 'node:crypto';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from './db';
import {
  GameError,
  GameState,
  autoMove,
  callUno,
  catchUno,
  chooseRouletteColor,
  drawAction,
  forfeit,
  newGame,
  playCard,
  viewFor,
} from './engine/engine';
import { COLORS, DEFAULT_SETTINGS, Settings } from './engine/types';
import type { LobbyPlayer, PublicRoomInfo, RoomView } from './api-types';

const { rooms, players, games, gameHistory, playerStats } = schema;

export const MAX_PLAYERS = 6;
export const CONNECTED_MS = 25_000;
const AFK_MS = 35_000; // a disconnected current player is auto-played after this long
const ROOM_TTL_HOURS = 24;

// State polling happens once per second per player. AFK detection only needs
// a lightweight check every few seconds, not on every player's every poll.
// This per-instance guard avoids duplicate game/player reads in warm functions.
const lastAfkCheckAt = new Map<string, number>();
const AFK_CHECK_INTERVAL_MS = 5_000;

export type ServiceTimings = string[];
function recordTiming(timings: ServiceTimings | undefined, name: string, startedAt: number) {
  timings?.push(`${name};dur=${(performance.now() - startedAt).toFixed(1)}`);
}

async function maybeAfkTick(code: string) {
  const now = Date.now();
  const last = lastAfkCheckAt.get(code) ?? 0;
  if (now - last < AFK_CHECK_INTERVAL_MS) return false;
  // Set before awaiting so concurrent polls in this instance do not all run it.
  lastAfkCheckAt.set(code, now);
  if (lastAfkCheckAt.size > 1_000) {
    for (const [room, checkedAt] of lastAfkCheckAt) {
      if (now - checkedAt > ROOM_TTL_HOURS * 60 * 60 * 1_000) lastAfkCheckAt.delete(room);
    }
  }
  await afkTick(code);
  return true;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ---------- validation ----------

export const nicknameSchema = z
  .string()
  .transform((s) => s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim())
  .refine((s) => s.length >= 1 && s.length <= 16, 'Nickname must be 1–16 characters');

export const settingsSchema = z.object({
  sevenZero: z.boolean(),
  stacking: z.boolean(),
  mercyLimit: z.number().int().min(10).max(40),
  handSize: z.number().int().min(3).max(10),
  unoPenalty: z.number().int().min(0).max(6),
  scoreTarget: z.number().int().min(0).max(5000),
});

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ready'), ready: z.boolean() }),
  z.object({ type: z.literal('settings'), settings: settingsSchema.partial() }),
  z.object({ type: z.literal('kick'), playerId: z.string().uuid() }),
  z.object({ type: z.literal('close') }),
  z.object({ type: z.literal('leave') }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('rematch') }),
  z.object({ type: z.literal('backToLobby') }),
  z.object({ type: z.literal('forceMove') }),
  z.object({
    type: z.literal('play'),
    cardId: z.number().int(),
    color: z.enum(COLORS).optional(),
    target: z.string().uuid().optional(),
  }),
  z.object({ type: z.literal('draw') }),
  z.object({ type: z.literal('roulette'), color: z.enum(COLORS) }),
  z.object({ type: z.literal('uno') }),
  z.object({ type: z.literal('catch') }),
]);
export type Action = z.infer<typeof actionSchema>;

// ---------- helpers ----------

const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
const normCode = (c: string) => c.trim().toUpperCase();

type Tx = Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];

async function bump(tx: Tx, code: string) {
  await tx.update(rooms).set({ rev: sql`${rooms.rev} + 1`, lastActivity: sql`now()` }).where(eq(rooms.code, code));
}

function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; cause?: { code?: string } };
  return err?.code === '23505' || err?.cause?.code === '23505';
}

/** Opportunistic cleanup of expired rooms (cascades to players/games/history/stats). */
async function cleanupOldRooms() {
  const db = getDb();
  await db.delete(rooms).where(sql`${rooms.lastActivity} < now() - make_interval(hours => ${ROOM_TTL_HOURS})`);
}

// ---------- room lifecycle ----------

export async function createRoom(nicknameRaw: string) {
  const nickname = nicknameSchema.parse(nicknameRaw);
  const db = getDb();
  cleanupOldRooms().catch(() => {});
  const token = randomBytes(24).toString('hex');
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = newCode();
    try {
      const playerId = await db.transaction(async (tx) => {
        await tx.insert(rooms).values({ code, settings: DEFAULT_SETTINGS });
        const [p] = await tx
          .insert(players)
          .values({ roomCode: code, nickname, tokenHash: hashToken(token), seat: 0, isHost: true, ready: true })
          .returning({ id: players.id });
        await tx.update(rooms).set({ hostId: p.id }).where(eq(rooms.code, code));
        await tx.insert(playerStats).values({ playerId: p.id, roomCode: code, nickname });
        return p.id;
      });
      return { code, token, playerId };
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new ApiError(500, 'Could not allocate a room code, please retry.');
}

export async function getRoomInfo(codeRaw: string): Promise<PublicRoomInfo | null> {
  const code = normCode(codeRaw);
  const db = getDb();
  const [room] = await db.select().from(rooms).where(eq(rooms.code, code));
  if (!room) return null;
  const ps = await db.select().from(players).where(and(eq(players.roomCode, code), eq(players.left, false))).orderBy(asc(players.seat));
  return {
    code,
    status: room.status as PublicRoomInfo['status'],
    playerCount: ps.length,
    maxPlayers: MAX_PLAYERS,
    hostName: ps.find((p) => p.isHost)?.nickname ?? null,
  };
}

export async function joinRoom(codeRaw: string, nicknameRaw: string) {
  const code = normCode(codeRaw);
  const nickname = nicknameSchema.parse(nicknameRaw);
  const db = getDb();
  const token = randomBytes(24).toString('hex');
  try {
    return await db.transaction(async (tx) => {
      const [room] = await tx.select().from(rooms).where(eq(rooms.code, code)).for('update');
      if (!room || room.status === 'closed') throw new ApiError(404, 'Room not found or closed.');
      if (room.status !== 'lobby') throw new ApiError(409, 'This game has already started.');
      const ps = await tx.select().from(players).where(and(eq(players.roomCode, code), eq(players.left, false)));
      if (ps.length >= MAX_PLAYERS) throw new ApiError(409, 'Room is full (max 6 players).');
      const seat = Math.max(-1, ...ps.map((p) => p.seat)) + 1;
      const [p] = await tx
        .insert(players)
        .values({ roomCode: code, nickname, tokenHash: hashToken(token), seat })
        .returning({ id: players.id });
      await tx.insert(playerStats).values({ playerId: p.id, roomCode: code, nickname });
      await bump(tx, code);
      return { code, token, playerId: p.id };
    });
  } catch (e) {
    if (isUniqueViolation(e)) throw new ApiError(409, 'That nickname is already taken in this room.');
    throw e;
  }
}

// ---------- reading state ----------

async function authenticate(code: string, token: string | null) {
  if (!token) throw new ApiError(401, 'Missing player token.');
  const db = getDb();
  const [p] = await db
    .select()
    .from(players)
    .where(and(eq(players.roomCode, code), eq(players.tokenHash, hashToken(token)), eq(players.left, false)));
  if (!p) throw new ApiError(401, 'You are not part of this room.');
  return p;
}

async function loadView(code: string, meId: string, timings?: ServiceTimings): Promise<RoomView> {
  const db = getDb();
  let queryStarted = performance.now();
  const [room] = await db.select().from(rooms).where(eq(rooms.code, code));
  recordTiming(timings, 'view_room', queryStarted);
  if (!room) throw new ApiError(404, 'Room not found.');
  // These view queries are independent once the room status is known. Run them
  // together so action responses don't pay the sum of three database round trips.
  const timedQuery = async <T,>(name: string, query: PromiseLike<T>): Promise<T> => {
    const started = performance.now();
    const result = await query;
    recordTiming(timings, name, started);
    return result;
  };
  const [ps, hist, gameRows] = await Promise.all([
    timedQuery(
      'view_players',
      db
        .select({ p: players, s: playerStats })
        .from(players)
        .leftJoin(playerStats, eq(playerStats.playerId, players.id))
        .where(and(eq(players.roomCode, code), eq(players.left, false)))
        .orderBy(asc(players.seat)),
    ),
    timedQuery(
      'view_history',
      db.select().from(gameHistory).where(eq(gameHistory.roomCode, code)).orderBy(desc(gameHistory.finishedAt)).limit(8),
    ),
    room.status === 'playing'
      ? timedQuery(
          'view_game',
          db.select().from(games).where(eq(games.roomCode, code)).orderBy(desc(games.startedAt)).limit(1),
        )
      : Promise.resolve([]),
  ]);
  const now = Date.now();
  const lobbyPlayers: LobbyPlayer[] = ps.map(({ p, s }) => ({
    id: p.id,
    nickname: p.nickname,
    ready: p.ready,
    isHost: p.isHost,
    connected: now - p.lastSeen.getTime() < CONNECTED_MS,
    seat: p.seat,
    games: s?.gamesPlayed ?? 0,
    wins: s?.wins ?? 0,
    points: s?.points ?? 0,
    knockouts: s?.knockouts ?? 0,
  }));
  let game: RoomView['game'] = null;
  let idleMs = 0;
  let currentConnected = true;
  const g = gameRows[0];
  if (g) {
    const st = g.state as GameState;
    game = viewFor(st, meId);
    idleMs = now - g.updatedAt.getTime();
    const cur = st.players[st.cur];
    const lp = lobbyPlayers.find((x) => x.id === cur?.id);
    currentConnected = !!lp?.connected;
  }
  return {
    code,
    status: room.status as RoomView['status'],
    hostId: room.hostId,
    settings: room.settings,
    rev: room.rev,
    players: lobbyPlayers,
    me: { id: meId, isHost: lobbyPlayers.find((p) => p.id === meId)?.isHost ?? false },
    game,
    gameId: g?.id,
    history: hist.map((h) => ({ round: h.round, winner: h.winnerName, points: h.points, at: h.finishedAt.toISOString() })),
    idleMs,
    currentConnected,
  };
}

export async function getState(codeRaw: string, token: string | null, clientRev: number | null, force: boolean, timings?: ServiceTimings) {
  const serviceStarted = performance.now();
  const code = normCode(codeRaw);
  let phaseStarted = performance.now();
  const me = await authenticate(code, token);
  recordTiming(timings, 'state_auth', phaseStarted);
  const db = getDb();
  // presence heartbeat (throttled); a returning player bumps rev so everyone sees them reconnect
  const stale = Date.now() - me.lastSeen.getTime();
  if (stale > 8_000) {
    phaseStarted = performance.now();
    await db.update(players).set({ lastSeen: sql`now()` }).where(eq(players.id, me.id));
    if (stale > CONNECTED_MS) await db.update(rooms).set({ rev: sql`${rooms.rev} + 1` }).where(eq(rooms.code, code));
    recordTiming(timings, 'state_heartbeat', phaseStarted);
  }
  phaseStarted = performance.now();
  const [room] = await db.select({ rev: rooms.rev, status: rooms.status }).from(rooms).where(eq(rooms.code, code));
  recordTiming(timings, 'state_room_rev', phaseStarted);
  if (!room) throw new ApiError(404, 'Room not found.');
  let checkedAfk = false;
  if (room.status === 'playing') {
    phaseStarted = performance.now();
    checkedAfk = await maybeAfkTick(code).catch(() => true);
    recordTiming(timings, 'state_afk', phaseStarted);
  }
  // The first room read is sufficient unless an AFK check could have mutated
  // the game. Normal lobby polls and throttled game polls save one DB round trip.
  let currentRev = room.rev;
  if (checkedAfk) {
    phaseStarted = performance.now();
    const [after] = await db.select({ rev: rooms.rev }).from(rooms).where(eq(rooms.code, code));
    recordTiming(timings, 'state_rev_check', phaseStarted);
    if (!after) throw new ApiError(404, 'Room not found.');
    currentRev = after.rev;
  }
  if (!force && clientRev !== null && clientRev === currentRev) {
    recordTiming(timings, 'state_total', serviceStarted);
    return { unchanged: true as const, rev: currentRev };
  }
  phaseStarted = performance.now();
  const view = await loadView(code, me.id, timings);
  recordTiming(timings, 'state_load_view', phaseStarted);
  recordTiming(timings, 'state_total', serviceStarted);
  return { view };
}

/** If the player whose turn it is has been disconnected for a while, play for them so the table never stalls. */
async function afkTick(code: string) {
  const db = getDb();
  const [g] = await db.select().from(games).where(and(eq(games.roomCode, code), eq(games.status, 'active'))).limit(1);
  if (!g || Date.now() - g.updatedAt.getTime() < AFK_MS) return;
  const st = g.state as GameState;
  const cur = st.players[st.cur];
  if (!cur || cur.eliminated || st.phase === 'over' || st.phase === 'matchOver') return;
  const [p] = await db.select().from(players).where(eq(players.id, cur.id));
  if (!p || Date.now() - p.lastSeen.getTime() < AFK_MS) return;
  await db.transaction(async (tx) => {
    const [room] = await tx.select().from(rooms).where(eq(rooms.code, code)).for('update');
    if (!room || room.status !== 'playing') return;
    const [fresh] = await tx.select().from(games).where(and(eq(games.roomCode, code), eq(games.status, 'active'))).for('update');
    if (!fresh || fresh.id !== g.id || fresh.updatedAt.getTime() !== g.updatedAt.getTime()) return; // someone acted meanwhile
    const state = fresh.state as GameState;
    // Recheck the player's heartbeat after acquiring the room/game locks.
    // A reconnect during the first stale check must not trigger an auto-move.
    const [latestPlayer] = await tx.select().from(players).where(eq(players.id, cur.id)).for('update');
    if (!latestPlayer || latestPlayer.left || Date.now() - latestPlayer.lastSeen.getTime() < AFK_MS) return;
    try {
      autoMove(state, cur.id);
    } catch {
      return;
    }
    await saveGame(tx, code, fresh.id, state);
    await bump(tx, code);
  });
}

// ---------- actions ----------

async function saveGame(tx: Tx, code: string, gameId: string, state: GameState) {
  const over = state.phase === 'over' || state.phase === 'matchOver';
  await tx
    .update(games)
    .set({ state, updatedAt: sql`now()`, status: over ? 'finished' : 'active', endedAt: over ? sql`now()` : null })
    .where(eq(games.id, gameId));
  if (!over) return;
  const winner = state.players.find((p) => p.id === state.winner);
  await tx.insert(gameHistory).values({
    roomCode: code,
    gameId,
    round: state.round,
    winnerName: winner?.name ?? '?',
    points: state.roundPoints,
    playerCount: state.players.length,
    summary: { scores: state.players.map((p) => ({ name: p.name, score: p.score, out: p.eliminated })) },
  });
  for (const p of state.players) {
    await tx
      .update(playerStats)
      .set({
        gamesPlayed: sql`${playerStats.gamesPlayed} + 1`,
        wins: p.id === state.winner ? sql`${playerStats.wins} + 1` : playerStats.wins,
        points: p.id === state.winner ? sql`${playerStats.points} + ${state.roundPoints}` : playerStats.points,
        knockouts: p.eliminated ? sql`${playerStats.knockouts} + 1` : playerStats.knockouts,
      })
      .where(eq(playerStats.playerId, p.id));
  }
}

export async function act(codeRaw: string, token: string | null, actionRaw: unknown, timings?: ServiceTimings): Promise<RoomView> {
  const serviceStarted = performance.now();
  const code = normCode(codeRaw);
  const action = actionSchema.safeParse(actionRaw);
  if (!action.success) throw new ApiError(400, 'Invalid action.');
  const a = action.data;
  let phaseStarted = performance.now();
  const me = await authenticate(code, token);
  recordTiming(timings, 'action_auth', phaseStarted);
  const db = getDb();

  phaseStarted = performance.now();
  await db.transaction(async (tx) => {
    let lockStarted = performance.now();
    const [room] = await tx.select().from(rooms).where(eq(rooms.code, code)).for('update');
    recordTiming(timings, 'action_room_lock', lockStarted);
    if (!room || room.status === 'closed') throw new ApiError(404, 'Room is closed.');
    // Authentication before the room lock is only a fast rejection. A kick,
    // leave or host transfer may have committed while this action was queued.
    const [actor] = await tx.select().from(players).where(and(eq(players.id, me.id), eq(players.roomCode, code), eq(players.left, false)));
    if (!actor) throw new ApiError(401, 'You are not part of this room.');
    const requireHost = () => {
      if (!actor.isHost || room.hostId !== actor.id) throw new ApiError(403, 'Only the host can do that.');
    };
    const activePlayers = () =>
      tx.select().from(players).where(and(eq(players.roomCode, code), eq(players.left, false))).orderBy(asc(players.seat));

    switch (a.type) {
      case 'ready': {
        if (room.status !== 'lobby') throw new ApiError(409, 'Game already started.');
        await tx.update(players).set({ ready: a.ready }).where(eq(players.id, me.id));
        break;
      }
      case 'settings': {
        requireHost();
        if (room.status !== 'lobby') throw new ApiError(409, 'Settings are locked during a game.');
        const merged = { ...room.settings, ...a.settings } as Settings;
        if (merged.handSize >= merged.mercyLimit) throw new ApiError(400, 'Starting hand must be smaller than the mercy limit.');
        await tx.update(rooms).set({ settings: settingsSchema.parse(merged) }).where(eq(rooms.code, code));
        break;
      }
      case 'kick': {
        requireHost();
        if (room.status !== 'lobby') throw new ApiError(409, 'Players can only be removed before the game starts.');
        if (a.playerId === me.id) throw new ApiError(400, "You can't remove yourself.");
        await tx.update(players).set({ left: true }).where(and(eq(players.id, a.playerId), eq(players.roomCode, code)));
        break;
      }
      case 'close': {
        requireHost();
        await tx.update(rooms).set({ status: 'closed' }).where(eq(rooms.code, code));
        await tx.update(games).set({ status: 'finished' }).where(and(eq(games.roomCode, code), eq(games.status, 'active')));
        break;
      }
      case 'leave': {
        await tx.update(players).set({ left: true, isHost: false }).where(eq(players.id, me.id));
        const rest = await activePlayers();
        if (rest.length === 0) {
          await tx.update(rooms).set({ status: 'closed' }).where(eq(rooms.code, code));
        } else {
          if (actor.isHost) {
            await tx.update(players).set({ isHost: true }).where(eq(players.id, rest[0].id));
            await tx.update(rooms).set({ hostId: rest[0].id }).where(eq(rooms.code, code));
          }
          if (room.status === 'playing') {
            const [g] = await tx.select().from(games).where(and(eq(games.roomCode, code), eq(games.status, 'active'))).for('update');
            if (g) {
              const st = g.state as GameState;
              forfeit(st, me.id);
              await saveGame(tx, code, g.id, st);
            }
          }
        }
        break;
      }
      case 'start':
      case 'rematch': {
        requireHost();
        const ps = await activePlayers();
        if (a.type === 'start' && room.status !== 'lobby') throw new ApiError(409, 'Game already started.');
        if (room.settings.handSize >= room.settings.mercyLimit) throw new ApiError(409, 'Starting hand must be smaller than the mercy limit.');
        if (a.type === 'rematch') {
          if (room.status !== 'playing') throw new ApiError(409, 'Start a new game from the lobby.');
          const [last] = await tx.select().from(games).where(eq(games.roomCode, code)).orderBy(desc(games.startedAt)).limit(1);
          if (!last || last.status !== 'finished') throw new ApiError(409, 'The round is still in progress.');
          const prev = last.state as GameState;
          if (prev.phase !== 'over' && prev.phase !== 'matchOver') throw new ApiError(409, 'This round was abandoned. Start a new game from the lobby.');
          if (prev.phase === 'over' && room.settings.scoreTarget > 0) {
            // keep playing towards the score target
            const scores: Record<string, number> = {};
            for (const p of prev.players) scores[p.id] = p.score;
            if (ps.length < 2) throw new ApiError(409, 'Need at least 2 players.');
            const state = newGame({ players: ps.map((p) => ({ id: p.id, name: p.nickname })), settings: room.settings, round: prev.round + 1, scores });
            await tx.insert(games).values({ roomCode: code, state, round: state.round });
            break;
          }
        }
        if (ps.length < 2) throw new ApiError(409, 'Need at least 2 players to start.');
        const state = newGame({ players: ps.map((p) => ({ id: p.id, name: p.nickname })), settings: room.settings });
        await tx.update(games).set({ status: 'finished' }).where(and(eq(games.roomCode, code), eq(games.status, 'active')));
        await tx.insert(games).values({ roomCode: code, state, round: 1 });
        await tx.update(rooms).set({ status: 'playing' }).where(eq(rooms.code, code));
        break;
      }
      case 'backToLobby': {
        requireHost();
        await tx.update(games).set({ status: 'finished' }).where(and(eq(games.roomCode, code), eq(games.status, 'active')));
        await tx.update(rooms).set({ status: 'lobby' }).where(eq(rooms.code, code));
        await tx.update(players).set({ ready: false }).where(and(eq(players.roomCode, code), eq(players.isHost, false)));
        break;
      }
      case 'forceMove': {
        requireHost();
        const [g] = await tx.select().from(games).where(and(eq(games.roomCode, code), eq(games.status, 'active'))).for('update');
        if (!g) throw new ApiError(409, 'No active round.');
        if (Date.now() - g.updatedAt.getTime() < 20_000) throw new ApiError(409, 'Give them a little longer (20s).');
        const st = g.state as GameState;
        try {
          autoMove(st, st.players[st.cur].id);
        } catch (e) {
          throw toApiError(e);
        }
        await saveGame(tx, code, g.id, st);
        break;
      }
      case 'play':
      case 'draw':
      case 'roulette':
      case 'uno':
      case 'catch': {
        if (room.status !== 'playing') throw new ApiError(409, 'No game in progress.');
        lockStarted = performance.now();
        const [g] = await tx.select().from(games).where(and(eq(games.roomCode, code), eq(games.status, 'active'))).for('update');
        recordTiming(timings, 'action_game_lock', lockStarted);
        if (!g) throw new ApiError(409, 'The round is over.');
        const st = g.state as GameState;
        try {
          if (a.type === 'play') playCard(st, me.id, a.cardId, { color: a.color, target: a.target });
          else if (a.type === 'draw') drawAction(st, me.id);
          else if (a.type === 'roulette') chooseRouletteColor(st, me.id, a.color);
          else if (a.type === 'uno') callUno(st, me.id);
          else catchUno(st, me.id);
        } catch (e) {
          throw toApiError(e);
        }
        lockStarted = performance.now();
        await saveGame(tx, code, g.id, st);
        recordTiming(timings, 'action_game_save', lockStarted);
        break;
      }
    }
    await bump(tx, code);
  });
  recordTiming(timings, 'action_transaction', phaseStarted);

  phaseStarted = performance.now();
  const view = await loadView(code, me.id, timings);
  recordTiming(timings, 'action_load_view', phaseStarted);
  recordTiming(timings, 'action_total', serviceStarted);
  return view;
}

function toApiError(e: unknown): Error {
  if (e instanceof GameError) return new ApiError(400, e.message);
  return e as Error;
}
