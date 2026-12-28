import assert from 'node:assert/strict';
import { newGame, viewFor, totalCards, playCard, drawAction, chooseRouletteColor, callUno, catchUno, type Rng, type GameState } from '../../src/lib/engine/engine';
import { DEFAULT_SETTINGS } from '../../src/lib/engine/types';
import { plan, type Decision } from './bot-policy';

function seeded(seed: number): Rng {
  let state=seed>>>0;
  return n=>{ state=(Math.imul(state,1664525)+1013904223)>>>0;return state%n; };
}
function control(s: GameState, id: string, d: Decision, rng: Rng) {
  const view=viewFor(s,id); // validate again at the moment the action is executed
  assert.equal(view.players.find(p=>p.isCurrent)?.id,id);
  if(d.type==='draw') {assert.equal(view.me.canDraw,true);drawAction(s,id,rng);}
  else if(d.type==='roulette') {assert.equal(view.me.mustChooseRouletteColor,true);chooseRouletteColor(s,id,d.color,rng);}
  else {assert.ok(view.me.playable.includes(d.cardId));playCard(s,id,d.cardId,{color:d.color,target:d.target},rng);}
}
const stats={matches:0,moves:0,unoCalls:0,missedUno:0,caught:0,roulette:0,defend:0,pressure:0,shed:0,virtualReactionMs:0};
for(let count=2;count<=6;count++) {
  let n=0;
  for(let seed=1;seed<=50;seed++) {
    const rng=seeded(count*10000+seed);
    const players=Array.from({length:count},(_,i)=>({id:'bot'+i,name:'Bot '+i}));
    const settings={...DEFAULT_SETTINGS, mercyLimit:seed%3===0?15:25, stacking:seed%5!==0, sevenZero:seed%7!==0};
    const s=newGame({players,settings,rng});
    let turns=0;
    while(s.phase==='play'||s.phase==='roulette') {
      assert.ok(++turns<=3000,`match stalled: ${count} players, seed ${seed}`);
      let id=s.players[s.cur].id;
      let view=viewFor(s,id);
      // Deliberately imperfect UNO/catch reaction: no special privileges.
      if(view.unoVuln&&view.unoVuln!==id&&rng(4)===0) {catchUno(s,id,rng);stats.caught++;}
      if(s.phase!=='play'&&s.phase!=='roulette')break;
      id=s.players[s.cur].id;view=viewFor(s,id);
      if(view.me.hand.length<=2&&!view.players.find(p=>p.id===id)?.unoCalled) {
        if(rng(5)!==0) {callUno(s,id);stats.unoCalls++;view=viewFor(s,id);}
        else stats.missedUno++;
      }
      const p=plan(view,rng);
      assert.ok(p.reactionMs>=240&&p.reactionMs<=1450);
      stats[p.goal]++;stats.virtualReactionMs+=p.reactionMs;stats.moves++;
      if(p.decision.type==='roulette')stats.roulette++;
      control(s,id,p.decision,rng);
      assert.equal(totalCards(s),168);
    }
    assert.ok(s.winner,`no winner: ${count}, seed ${seed}`);
    stats.matches++;n++;
  }
  console.log(`PASS ${count} players: ${n} seeded offline matches`);
}
console.log(JSON.stringify({...stats,averageVirtualReactionMs:Math.round(stats.virtualReactionMs/stats.moves)},null,2));
