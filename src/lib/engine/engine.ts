// Server-authoritative UNO Show 'em No Mercy engine (pure logic, no I/O).
// Rules source: Mattel instruction sheet HWV18 (service.mattel.com/instruction_sheets/HVW18-Eng.pdf).
import { randomInt } from 'node:crypto';
import {
  COLORS,
  Card,
  Color,
  GameEvent,
  HandTransfer,
  GameView,
  Kind,
  Phase,
  Settings,
  cardPoints,
  drawValue,
  isWild,
} from './types';

export type Rng = (n: number) => number; // integer in [0, n)
export const secureRng: Rng = (n) => randomInt(n);

export class GameError extends Error {}

export interface PlayerG {
  id: string;
  name: string;
  hand: Card[];
  eliminated: boolean;
  unoCalled: boolean;
  score: number;
}

export interface GameState {
  settings: Settings;
  players: PlayerG[]; // seat order (clockwise)
  draw: Card[]; // top of pile = end of array
  discard: Card[]; // top card = end of array
  setAside: Card[]; // hands of knocked-out players, reshuffled with the discard pile
  dir: 1 | -1;
  cur: number;
  color: Color;
  pending: number; // stacked draw penalty waiting for the current player
  pendingMin: number; // a stacking card must be worth at least this much
  phase: Phase;
  winner: string | null;
  unoVuln: string | null; // player with 1 card who has not yet called UNO
  round: number;
  turn: number;
  seq: number;
  events: GameEvent[];
  roundPoints: number;
}

export function shuffle<T>(arr: T[], rng: Rng = secureRng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 168-card deck. Per colour (x4): numbers 0-9 twice (20), Skip x3, Reverse x3, Draw 2 x3, Draw 4 x3,
 * Discard All x3, Skip Everyone x2 = 37. Wilds: Wild Reverse Draw 4 x8, Wild Draw 6 x4, Wild Draw 10 x4,
 * Wild Color Roulette x4 = 20. Total 4*37 + 20 = 168. (The Mattel sheet states the 168 total; the per-card
 * split is the community-documented distribution that sums to it.)
 */
export function buildDeck(): Card[] {
  const cards: Card[] = [];
  let id = 0;
  const add = (kind: Kind, color: Color | null, value: number | null = null) =>
    cards.push({ id: id++, kind, color, value });
  for (const c of COLORS) {
    for (let n = 0; n <= 9; n++) {
      add('number', c, n);
      add('number', c, n);
    }
    for (let i = 0; i < 3; i++) {
      add('skip', c);
      add('reverse', c);
      add('draw2', c);
      add('draw4', c);
      add('discardAll', c);
    }
    add('skipAll', c);
    add('skipAll', c);
  }
  for (let i = 0; i < 8; i++) add('wildRev4', null);
  for (let i = 0; i < 4; i++) {
    add('wild6', null);
    add('wild10', null);
    add('roulette', null);
  }
  return cards;
}

function log(s: GameState, type: string, text: string, extra: Partial<GameEvent> = {}) {
  s.seq += 1;
  s.events.push({ n: s.seq, type, text, ...extra });
  if (s.events.length > 60) s.events.splice(0, s.events.length - 60);
}

export interface NewGameOpts {
  players: { id: string; name: string }[];
  settings: Settings;
  round?: number;
  scores?: Record<string, number>;
  rng?: Rng;
}

export function newGame(o: NewGameOpts): GameState {
  const rng = o.rng ?? secureRng;
  if (o.players.length < 2 || o.players.length > 6) throw new GameError('Need 2-6 players');
  if (o.settings.handSize >= o.settings.mercyLimit) throw new GameError('Starting hand must be smaller than the mercy limit.');
  const round = o.round ?? 1;
  const draw = shuffle(buildDeck(), rng);
  const players: PlayerG[] = o.players.map((p) => ({
    id: p.id,
    name: p.name,
    hand: [],
    eliminated: false,
    unoCalled: false,
    score: o.scores?.[p.id] ?? 0,
  }));
  for (let i = 0; i < o.settings.handSize; i++) for (const p of players) p.hand.push(draw.pop()!);
  // Starter card: action cards are ignored (put back at the bottom) until a number card shows.
  const skipped: Card[] = [];
  let top = draw.pop()!;
  while (top.kind !== 'number') {
    skipped.push(top);
    top = draw.pop()!;
  }
  draw.unshift(...skipped);
  const dealer = (round - 1) % players.length;
  const s: GameState = {
    settings: o.settings,
    players,
    draw,
    discard: [top],
    setAside: [],
    dir: 1,
    cur: (dealer + 1) % players.length,
    color: top.color!,
    pending: 0,
    pendingMin: 0,
    phase: 'play',
    winner: null,
    unoVuln: null,
    round,
    turn: 0,
    seq: 0,
    events: [],
    roundPoints: 0,
  };
  log(s, 'start', `Round ${round} begins. ${players[s.cur].name} goes first.`);
  return s;
}

// ---------- helpers ----------

function topCard(s: GameState): Card {
  return s.discard[s.discard.length - 1];
}

function activePlayers(s: GameState): PlayerG[] {
  return s.players.filter((p) => !p.eliminated);
}

function step(s: GameState, from: number, steps: number, dir: 1 | -1 = s.dir): number {
  const n = s.players.length;
  let i = from;
  for (let k = 0; k < steps; k++) {
    do {
      i = (i + dir + n) % n;
    } while (s.players[i].eliminated);
  }
  return i;
}

function advance(s: GameState, steps: number) {
  s.cur = step(s, s.cur, steps);
  s.turn += 1;
}

function drawOne(s: GameState, rng: Rng): Card | undefined {
  if (s.draw.length === 0) {
    const top = s.discard.pop()!;
    const pool = [...s.discard, ...s.setAside];
    s.discard = [top];
    s.setAside = [];
    s.draw = shuffle(pool, rng);
    if (pool.length) log(s, 'reshuffle', 'Draw pile reshuffled.');
  }
  return s.draw.pop();
}

function giveCards(s: GameState, p: PlayerG, n: number, rng: Rng): Card[] {
  const got: Card[] = [];
  for (let i = 0; i < n; i++) {
    const c = drawOne(s, rng);
    if (!c) break;
    p.hand.push(c);
    got.push(c);
    if (p.hand.length >= s.settings.mercyLimit) break; // already out; no point drawing more
  }
  if (p.hand.length > 2) p.unoCalled = false;
  return got;
}

function finishRound(s: GameState, winner: PlayerG, reason: string) {
  let pts = 0;
  for (const p of s.players) {
    if (p === winner) continue;
    pts += p.eliminated ? 250 : p.hand.reduce((a, c) => a + cardPoints(c), 0);
  }
  winner.score += pts;
  s.roundPoints = pts;
  s.winner = winner.id;
  s.pending = 0;
  s.pendingMin = 0;
  s.unoVuln = null;
  const target = s.settings.scoreTarget;
  s.phase = target > 0 && winner.score >= target ? 'matchOver' : 'over';
  log(s, 'win', `${winner.name} wins the round ${reason}! (+${pts} points)`, { player: winner.id });
}

/** Knock out anyone at/above the mercy limit, then end the round if only one player is left. */
function checkMercy(s: GameState): boolean {
  if (s.phase === 'over' || s.phase === 'matchOver') return false;
  const curBefore = s.players[s.cur];
  for (const p of s.players) {
    if (!p.eliminated && p.hand.length >= s.settings.mercyLimit) {
      p.eliminated = true;
      s.setAside.push(...p.hand);
      const count = p.hand.length;
      p.hand = [];
      if (s.unoVuln === p.id) s.unoVuln = null;
      log(s, 'eliminated', `${p.name} reached ${count} cards and is knocked out!`, { player: p.id });
    }
  }
  const alive = activePlayers(s);
  if (alive.length === 1) {
    finishRound(s, alive[0], 'by knocking everyone else out');
    return true;
  }
  if (curBefore.eliminated) {
    s.pending = 0;
    s.pendingMin = 0;
    if (s.phase === 'roulette') s.phase = 'play';
    advance(s, 1);
    return true;
  }
  return false;
}

function matches(s: GameState, c: Card): boolean {
  if (isWild(c)) return true;
  if (c.color === s.color) return true;
  const top = topCard(s);
  if (top.kind === 'number') return c.kind === 'number' && c.value === top.value;
  return c.kind === top.kind && !isWild(top);
}

export function canPlay(s: GameState, c: Card): boolean {
  if (s.phase !== 'play') return false;
  if (s.pending > 0) {
    const v = drawValue(c);
    return s.settings.stacking && v > 0 && v >= s.pendingMin;
  }
  return matches(s, c);
}

function currentPlayer(s: GameState, playerId: string): PlayerG {
  const p = s.players[s.cur];
  if (s.phase === 'over' || s.phase === 'matchOver') throw new GameError('The round is over.');
  if (p.id !== playerId) throw new GameError("It's not your turn.");
  if (p.eliminated) throw new GameError('You have been knocked out.');
  return p;
}

// ---------- actions ----------

export interface PlayOpts {
  color?: Color; // required for Wild Reverse Draw 4 / Wild Draw 6 / Wild Draw 10
  target?: string; // required for a 7 (swap partner) when sevenZero is on
}

export function playCard(s: GameState, playerId: string, cardId: number, opts: PlayOpts = {}, rng: Rng = secureRng) {
  if (s.phase === 'roulette') throw new GameError('Waiting for the roulette colour to be chosen.');
  const p = currentPlayer(s, playerId);
  const idx = p.hand.findIndex((c) => c.id === cardId);
  if (idx < 0) throw new GameError("You don't have that card.");
  const card = p.hand[idx];
  if (!canPlay(s, card)) {
    throw new GameError(s.pending > 0 ? `You must stack a draw card worth ${s.pendingMin}+ or take the penalty.` : "That card can't be played now.");
  }
  const needsColor = isWild(card) && card.kind !== 'roulette';
  if (needsColor && (!opts.color || !COLORS.includes(opts.color))) throw new GameError('Choose a colour.');
  const isSeven = s.settings.sevenZero && card.kind === 'number' && card.value === 7;
  let target: PlayerG | undefined;
  if (isSeven && p.hand.length > 1) {
    target = s.players.find((x) => x.id === opts.target);
    if (!target || target === p || target.eliminated) throw new GameError('Choose another player to swap hands with.');
  }

  s.unoVuln = null; // the window to catch the previous player has closed
  p.hand.splice(idx, 1);
  s.discard.push(card);
  log(s, 'play', `${p.name} played ${describe(card)}.`, { player: p.id, card });

  if (p.hand.length === 0) {
    if (card.color) s.color = card.color;
    finishRound(s, p, 'by playing their last card');
    return;
  }

  if (card.color) s.color = card.color;
  else if (card.kind !== 'roulette') s.color = opts.color!;
  if (needsColor) log(s, 'color', `Colour is now ${s.color}.`);

  const live = activePlayers(s).length;
  switch (card.kind) {
    case 'number':
      if (s.settings.sevenZero && card.value === 7 && target) {
        const tmp = p.hand;
        p.hand = target.hand;
        target.hand = tmp;
        p.unoCalled = target.unoCalled = false;
        log(s, 'swap', `${p.name} swapped hands with ${target.name}!`, { player: p.id, motion: { kind: 'swap', transfers: [{from:p.id,to:target.id},{from:target.id,to:p.id}] } });
      } else if (s.settings.sevenZero && card.value === 0) {
        const transfers = rotateHands(s);
        log(s, 'rotate', 'Everyone passed their hand along!', { motion: { kind: 'rotate', transfers } });
      }
      if (!checkMercy(s) && s.phase === 'play') advance(s, 1);
      break;
    case 'skip':
      log(s, 'skip', `${s.players[step(s, s.cur, 1)].name} is skipped.`);
      advance(s, 2);
      break;
    case 'reverse':
      s.dir = (s.dir * -1) as 1 | -1;
      log(s, 'reverse', 'Direction reversed!');
      advance(s, live === 2 ? 2 : 1); // with two players a Reverse acts like a Skip
      break;
    case 'skipAll':
      log(s, 'skip', `${p.name} skipped everyone and plays again.`);
      advance(s, 0);
      break;
    case 'discardAll': {
      const color = card.color!;
      const extra = p.hand.filter((c) => c.color === color);
      p.hand = p.hand.filter((c) => c.color !== color);
      // extras go *under* the Discard All card, which stays on top
      s.discard.splice(s.discard.length - 1, 0, ...extra);
      if (extra.length) log(s, 'discardAll', `${p.name} dumped ${extra.length} more ${color} card${extra.length > 1 ? 's' : ''}!`, { player: p.id });
      if (p.hand.length === 0) {
        finishRound(s, p, 'by discarding their whole hand');
        return;
      }
      advance(s, 1);
      break;
    }
    case 'draw2':
    case 'draw4':
    case 'wild6':
    case 'wild10':
    case 'wildRev4': {
      if (card.kind === 'wildRev4') {
        s.dir = (s.dir * -1) as 1 | -1;
        log(s, 'reverse', 'Direction reversed!');
      }
      const v = drawValue(card);
      if (!s.settings.stacking) {
        // no stacking: next player takes the penalty immediately and loses their turn
        const victimIdx = card.kind === 'wildRev4' && live === 2 ? s.cur : step(s, s.cur, 1);
        const victim = s.players[victimIdx];
        s.cur = victimIdx;
        takePenalty(s, victim, v, rng);
        break;
      }
      s.pending += v;
      s.pendingMin = v;
      // Two players + Wild Reverse Draw 4: the reversal makes it YOUR turn facing the penalty.
      advance(s, card.kind === 'wildRev4' && live === 2 ? 0 : 1);
      log(s, 'penalty', `Penalty is now +${s.pending}.`, { motion: { kind: 'stack', added: v, total: s.pending } });
      break;
    }
    case 'roulette':
      s.cur = step(s, s.cur, 1);
      s.turn += 1;
      s.phase = 'roulette';
      log(s, 'roulette', `${s.players[s.cur].name} must pick a colour for Roulette!`, { player: s.players[s.cur].id });
      break;
  }
  if (s.phase === 'play' || s.phase === 'roulette') {
    if (p.hand.length === 1 && !p.unoCalled && !p.eliminated) s.unoVuln = p.id;
    checkMercy(s);
  }
}

function rotateHands(s: GameState): HandTransfer[] {
  const act = s.players.filter((p) => !p.eliminated);
  const order: PlayerG[] = [];
  let i = s.cur;
  for (let k = 0; k < act.length; k++) {
    order.push(s.players[i]);
    i = step(s, i, 1);
  }
  const hands = order.map((p) => p.hand);
  // each player's hand moves to the next player in the current direction of play
  order.forEach((p, k) => {
    p.hand = hands[(k - 1 + order.length) % order.length];
    p.unoCalled = false;
  });
  return order.map((p,k)=>({from:p.id,to:order[(k+1)%order.length].id}));
}

function takePenalty(s: GameState, victim: PlayerG, n: number, rng: Rng) {
  const got = giveCards(s, victim, n, rng);
  s.pending = 0;
  s.pendingMin = 0;
  log(s, 'draw', `${victim.name} drew ${got.length} cards and loses their turn.`, { player: victim.id, motion: { kind: 'penalty-draw', count: got.length, player: victim.id } });
  if (!checkMercy(s) && s.phase === 'play') advance(s, 1);
}

export function drawAction(s: GameState, playerId: string, rng: Rng = secureRng) {
  if (s.phase === 'roulette') throw new GameError('Waiting for the roulette colour to be chosen.');
  const p = currentPlayer(s, playerId);
  if (s.pending > 0) {
    s.unoVuln = null;
    takePenalty(s, p, s.pending, rng);
    return;
  }
  if (p.hand.some((c) => canPlay(s, c))) throw new GameError('You have a playable card — you must play it.');
  s.unoVuln = null;
  // Draw until a playable card shows up; that card must then be played.
  let drawn = 0;
  let found = false;
  while (!found) {
    const c = drawOne(s, rng);
    if (!c) break;
    p.hand.push(c);
    drawn++;
    if (matches(s, c) && canPlay(s, c)) found = true;
    if (p.hand.length >= s.settings.mercyLimit) break;
  }
  if (p.hand.length > 2) p.unoCalled = false;
  log(s, 'draw', `${p.name} drew ${drawn} card${drawn === 1 ? '' : 's'}${found ? ' and can play one' : ''}.`, { player: p.id });
  const out = checkMercy(s);
  if (!out && s.phase === 'play' && !found) advance(s, 1); // nothing left to draw
}

export function chooseRouletteColor(s: GameState, playerId: string, color: Color, rng: Rng = secureRng) {
  if (s.phase !== 'roulette') throw new GameError('No roulette is pending.');
  const p = currentPlayer(s, playerId);
  if (!COLORS.includes(color)) throw new GameError('Choose a colour.');
  s.unoVuln = null;
  let n = 0;
  for (;;) {
    const c = drawOne(s, rng);
    if (!c) break;
    p.hand.push(c);
    n++;
    if (c.color === color) break; // wild cards never count
  }
  if (p.hand.length > 2) p.unoCalled = false;
  s.color = color;
  s.phase = 'play';
  log(s, 'draw', `${p.name} chose ${color} and drew ${n} cards before hitting it. Turn lost!`, { player: p.id });
  if (!checkMercy(s) && s.phase === 'play') advance(s, 1);
}

export function callUno(s: GameState, playerId: string) {
  const p = s.players.find((x) => x.id === playerId);
  if (!p || p.eliminated) throw new GameError('Not in the game.');
  if (s.phase === 'over' || s.phase === 'matchOver') throw new GameError('The round is over.');
  if (p.hand.length > 2) throw new GameError('You can only call UNO with 1–2 cards.');
  if (p.unoCalled) throw new GameError('You already called UNO for this hand.');
  p.unoCalled = true;
  if (s.unoVuln === p.id) s.unoVuln = null;
  log(s, 'uno', `${p.name} shouts UNO!`, { player: p.id });
}

export function catchUno(s: GameState, byId: string, rng: Rng = secureRng) {
  if (s.phase === 'over' || s.phase === 'matchOver') throw new GameError('The round is over.');
  const by = s.players.find((x) => x.id === byId);
  if (!by || by.eliminated) throw new GameError('Not in the game.');
  const v = s.players.find((x) => x.id === s.unoVuln);
  if (!v || v.id === byId) throw new GameError('Nobody to catch.');
  s.unoVuln = null;
  const got = giveCards(s, v, s.settings.unoPenalty, rng);
  log(s, 'caught', `${by.name} caught ${v.name} forgetting UNO! ${v.name} draws ${got.length}.`, { player: v.id });
  checkMercy(s);
}

/** Server-side fallback for an absent player: play something sensible so the table never stalls. */
export function autoMove(s: GameState, playerId: string, rng: Rng = secureRng) {
  const p = s.players[s.cur];
  if (p.id !== playerId) return;
  if (s.phase === 'roulette') {
    chooseRouletteColor(s, playerId, COLORS[rng(4)], rng);
    return;
  }
  const options = p.hand.filter((c) => canPlay(s, c));
  if (options.length === 0) {
    drawAction(s, playerId, rng);
    return;
  }
  const counts: Record<string, number> = {};
  for (const c of p.hand) if (c.color) counts[c.color] = (counts[c.color] ?? 0) + 1;
  const best = (COLORS.slice() as Color[]).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0))[0];
  const card = options.sort((a, b) => Number(isWild(a)) - Number(isWild(b)))[0];
  const others = s.players.filter((x) => x !== p && !x.eliminated).sort((a, b) => a.hand.length - b.hand.length);
  playCard(s, playerId, card.id, { color: best, target: others[0]?.id }, rng);
}

export function describe(c: Card): string {
  const names: Record<Kind, string> = {
    number: String(c.value),
    skip: 'Skip',
    reverse: 'Reverse',
    draw2: 'Draw 2',
    draw4: 'Draw 4',
    skipAll: 'Skip Everyone',
    discardAll: 'Discard All',
    wildRev4: 'Wild Reverse Draw 4',
    wild6: 'Wild Draw 6',
    wild10: 'Wild Draw 10',
    roulette: 'Wild Color Roulette',
  };
  return `${c.color ? c.color + ' ' : ''}${names[c.kind]}`;
}

// ---------- per-player view (what is allowed to leave the server) ----------

export function viewFor(s: GameState, playerId: string): GameView {
  const me = s.players.find((p) => p.id === playerId);
  const myTurn = !!me && s.players[s.cur].id === playerId && !me.eliminated;
  const playable = myTurn && s.phase === 'play' ? me!.hand.filter((c) => canPlay(s, c)).map((c) => c.id) : [];
  return {
    me: {
      id: playerId,
      hand: me ? me.hand : [],
      playable,
      canDraw: myTurn && s.phase === 'play' && (s.pending > 0 || playable.length === 0),
      mustChooseRouletteColor: myTurn && s.phase === 'roulette',
      eliminated: !!me?.eliminated,
    },
    players: s.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      count: p.hand.length,
      eliminated: p.eliminated,
      unoCalled: p.unoCalled,
      score: p.score,
      isCurrent: i === s.cur && s.phase !== 'over' && s.phase !== 'matchOver',
    })),
    top: topCard(s),
    color: s.color,
    dir: s.dir,
    pending: s.pending,
    pendingMin: s.pendingMin,
    drawCount: s.draw.length,
    phase: s.phase,
    rouletteTarget: s.phase === 'roulette' ? s.players[s.cur].id : null,
    winner: s.winner,
    unoVuln: s.unoVuln,
    round: s.round,
    turn: s.turn,
    settings: s.settings,
    events: s.events.slice(-30),
    roundPoints: s.roundPoints,
  };
}

/** Total cards across every zone — must always equal 168. Used by tests and a runtime assertion. */
export function totalCards(s: GameState): number {
  return s.draw.length + s.discard.length + s.setAside.length + s.players.reduce((a, p) => a + p.hand.length, 0);
}

/** A player leaves (or is removed) mid-round: their cards are set aside and play continues without them. */
export function forfeit(s: GameState, playerId: string) {
  if (s.phase === 'over' || s.phase === 'matchOver') return;
  const i = s.players.findIndex((p) => p.id === playerId);
  if (i < 0 || s.players[i].eliminated) return;
  const p = s.players[i];
  p.eliminated = true;
  s.setAside.push(...p.hand);
  p.hand = [];
  if (s.unoVuln === p.id) s.unoVuln = null;
  log(s, 'left', `${p.name} left the game.`, { player: p.id });
  const alive = activePlayers(s);
  if (alive.length === 1) {
    finishRound(s, alive[0], 'as the last player standing');
    return;
  }
  if (i === s.cur) {
    s.pending = 0;
    s.pendingMin = 0;
    if (s.phase === 'roulette') s.phase = 'play';
    advance(s, 1);
  }
}
