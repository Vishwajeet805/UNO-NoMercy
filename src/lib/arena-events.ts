import type { GameEvent, GameView } from './engine/types';

/** Event numbers are round-local, not global. Never replay history after mounting,
 * rematching or recovering from a truncated event log.
 */
export type ArenaCursor = { round: number; turn: number; phase: GameView['phase']; last: number };
export const arenaCursor = (game: GameView): ArenaCursor => ({
  round: game.round, turn: game.turn, phase: game.phase, last: game.events.at(-1)?.n ?? 0,
});
export function readArenaEvents(previous: ArenaCursor, game: GameView) {
  const next = arenaCursor(game);
  const reset = previous.round !== next.round || next.turn < previous.turn || next.last < previous.last
    || ((previous.phase === 'over' || previous.phase === 'matchOver') && next.phase !== 'over' && next.phase !== 'matchOver');
  const fresh: GameEvent[] = reset
    ? []
    : game.events.filter(e => e.n > previous.last);
  // The most recent confirmed movement is enough visual feedback. Never schedule
  // a backlog of animations or sounds after resuming a background tab.
  const gap = !reset && fresh.length > 0 && fresh[0].n > previous.last + 1;
  return { next, reset, gap, fresh, movement: fresh.findLast(e => !!e.player && (e.type === 'draw' || (e.type === 'play' && !!e.card))) };
}
