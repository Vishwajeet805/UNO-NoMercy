// Offline QA only. It is deliberately not imported by production code.
// The policy receives ONLY the same GameView each human is allowed to see.
import { COLORS, type Card, type Color, type GameView, drawValue, isWild } from '../../src/lib/engine/types';
import type { Rng } from '../../src/lib/engine/engine';

export type Goal = 'shed' | 'defend' | 'pressure';
export type Decision =
  | { type: 'draw' }
  | { type: 'roulette'; color: Color }
  | { type: 'play'; cardId: number; color?: Color; target?: string };

export function strategy(g: GameView): Goal {
  if (g.pending > 0 || g.me.hand.length >= g.settings.mercyLimit - 5) return 'defend';
  if (g.players.some(p => p.id !== g.me.id && !p.eliminated && p.count <= 2)) return 'pressure';
  return 'shed';
}

function preferredColor(hand: Card[], rng: Rng): Color {
  const counts = COLORS.map(c => ({c, count:hand.filter(card=>card.color===c).length, tie:rng(100)}));
  return counts.sort((a,b)=>b.count-a.count||a.tie-b.tie)[0].c;
}

function score(card: Card, g: GameView, goal: Goal): number {
  const remaining = g.me.hand.length-1;
  if (remaining === 0) return 1000;
  const same = g.me.hand.filter(c=>c.id!==card.id && c.color===card.color).length;
  const others = g.players.filter(p=>p.id!==g.me.id&&!p.eliminated);
  const least = Math.min(...others.map(p=>p.count));
  let value = card.color ? same*.8 : -2; // preserve flexible wilds if sensible
  if (card.kind === 'discardAll') value += same*4+3;
  if (g.settings.sevenZero&&card.kind==='number'&&card.value===7) value += (remaining-least)*3;
  if (card.kind==='skipAll') value+=goal==='pressure'?7:3;
  if (drawValue(card)>0) value+=goal==='pressure'?drawValue(card)*1.4:goal==='defend'?drawValue(card)*.7:1;
  return value;
}

export function tactics(g: GameView, goal: Goal, rng: Rng): Decision {
  if (g.me.mustChooseRouletteColor) return {type:'roulette',color:preferredColor(g.me.hand,rng)};
  const playable = g.me.hand.filter(c=>g.me.playable.includes(c.id));
  if (playable.length===0) return {type:'draw'};
  // Human-like imperfect decision making: one in six choices samples a legal
  // alternative rather than always picking the highest-scored action.
  if (g.pending>0 && g.me.canDraw && goal==='defend' && rng(10)===0) return {type:'draw'};
  const ranked=playable.map(card=>({card,score:score(card,g,goal),tie:rng(100)}))
    .sort((a,b)=>b.score-a.score||a.tie-b.tie);
  const chosen = ranked[rng(6)===0?rng(ranked.length):0].card;
  const d: Decision={type:'play',cardId:chosen.id};
  if (isWild(chosen)&&chosen.kind!=='roulette') d.color=preferredColor(g.me.hand.filter(c=>c.id!==chosen.id),rng);
  if (g.settings.sevenZero&&chosen.kind==='number'&&chosen.value===7&&g.me.hand.length>1) {
    const candidates=g.players.filter(p=>p.id!==g.me.id&&!p.eliminated).sort((a,b)=>a.count-b.count);
    d.target=candidates[rng(7)===0?rng(candidates.length):0]?.id;
  }
  return d;
}

/** Virtual reaction time; headless bot simulation tracks it without sleeping. */
export function reactionWindow(g: GameView, rng: Rng): number {
  return 240+rng(620)+Math.min(380,g.me.hand.length*12)+(g.pending>0?180:0);
}

export function plan(g: GameView, rng: Rng): { goal: Goal; decision: Decision; reactionMs: number } {
  const goal=strategy(g);
  return {goal,decision:tactics(g,goal,rng),reactionMs:reactionWindow(g,rng)};
}
