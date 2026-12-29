import { drawValue, type Color, type GameView } from './engine/types';
import type { ArenaCursor } from './arena-events';
import { readArenaEvents } from './arena-events';

export type CinematicCue = { n:number; kind:'penalty'|'wild-penalty'|'roulette-open'|'roulette-resolve'; color:Color; strength:number };
export type MercyRisk = 'warning'|'critical';
export function mercyRisk(count:number, eliminated:boolean, limit:number):MercyRisk|undefined {
  const remaining=limit-count;
  return eliminated||remaining<=0||remaining>5?undefined:remaining<=2?'critical':'warning';
}
export function mercyRisks(game:GameView):Map<string,MercyRisk> {
  return new Map(game.players.flatMap(p=>{
    const risk=mercyRisk(p.count,p.eliminated,game.settings.mercyLimit);
    return risk?[[p.id,risk] as const]:[];
  }));
}
export function newMercyRisks(previous:ReadonlyMap<string,MercyRisk>, next:ReadonlyMap<string,MercyRisk>) {
  return [...next].filter(([id,risk])=>!previous.has(id)||(risk==='critical'&&previous.get(id)==='warning')).map(([id])=>id);
}

/** Use only a recent confirmed move. No parsing text, guessing roulette colour,
 * or replaying a backlog, historical snapshot or completed round. */
export function cinematicCue(previous:ArenaCursor, game:GameView):CinematicCue|null {
  const batch=readArenaEvents(previous,game);
  if(batch.reset||batch.gap||game.phase==='over'||game.phase==='matchOver'||!batch.movement)return null;
  const moved=batch.movement;
  if(previous.phase==='roulette'&&game.phase==='play'&&game.top.kind==='roulette'&&moved.type==='draw'
      &&batch.fresh.filter(e=>e.type==='draw').length===1&&!batch.fresh.some(e=>e.type==='play'))
    return {n:moved.n,kind:'roulette-resolve',color:game.color,strength:0};
  // With stacking off, the confirmed play and immediate draw are one action.
  const directDraw=!game.settings?.stacking&&moved.type==='draw'&&batch.action?.motion?.kind==='penalty-draw'
    &&batch.fresh.filter(e=>e.type==='play').length===1&&batch.fresh.filter(e=>e.type==='draw').length===1;
  const play=moved.type==='play'?moved:directDraw?batch.fresh.findLast(e=>e.type==='play'):undefined;
  const card=play?.card;
  if(!card||card.id!==game.top.id)return null;
  if(card.kind==='roulette'&&game.phase==='roulette')return {n:play!.n,kind:'roulette-open',color:game.color,strength:0};
  const strength=drawValue(card);
  if(!strength)return null;
  return {n:play!.n,kind:card.color===null?'wild-penalty':'penalty',color:game.color,strength};
}
