/** Test-only fixtures derived from the actual game engine, not production routes. */
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameTable } from '../../src/components/GameTable';
import { newGame, viewFor, autoMove, type Rng, type GameState } from '../../src/lib/engine/engine';
import { DEFAULT_SETTINGS } from '../../src/lib/engine/types';
import type { RoomView } from '../../src/lib/api-types';

function rngFor(seed:number):Rng {
  let x=seed>>>0;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};
}
function room(s:GameState, code:string):RoomView {
  const p=s.players[s.cur];
  const players=s.players.map((x,i)=>({id:x.id,nickname:x.name,ready:true,isHost:i===0,connected:true,seat:i,games:0,wins:0,points:0,knockouts:0}));
  return {code,status:'playing',hostId:s.players[0].id,settings:s.settings,rev:1,players,me:{id:p.id,isHost:p.id===s.players[0].id},game:viewFor(s,p.id),history:[],idleMs:0,currentConnected:true};
}
function scene(n:number,code:string,stress=false):RoomView {
  for(let seed=1;seed<=100;seed++) {
    const rng=rngFor(seed*101+n);
    const s=newGame({players:Array.from({length:n},(_,i)=>({id:'p'+i,name:['Alex','Rahul','Priya','Riya','Kabir','Anaya'][i]})),settings:{...DEFAULT_SETTINGS,mercyLimit:35},rng});
    for(let i=0;i<250&&(s.phase==='play'||s.phase==='roulette');i++) {
      if(s.phase==='play'&&s.turn>0&&(!stress||(s.pending>0&&s.players[s.cur].hand.length>=13)))return room(s,code);
      autoMove(s,s.players[s.cur].id,rng);
    }
  }
  throw new Error('Unable to construct deterministic scene: '+code);
}
const fixtures={duel:scene(2,'DUEL22'),table:scene(6,'TABLE6'),penalty:scene(6,'STACK6',true)};
if(process.argv.includes('--json'))process.stdout.write(JSON.stringify(fixtures));
else {
  for(const [name,view] of Object.entries(fixtures)) {
    const html=renderToStaticMarkup(<GameTable view={view} act={async()=>true} notify={()=>{}} pendingAction={null}/>);
    assert.match(html,/game-arena/);assert.match(html,/arena-draw-stack/);assert.match(html,/arena-discard-stack/);
    assert.match(html,/static-direction-arrow/);
    assert.equal((html.match(/class="opponent-seat /g)||[]).length,view.players.length-1);
    assert.match(html,/aria-label="Your hand"/);
    assert.match(html,/aria-label="Draw pile,/);
    console.log(`PASS ${name}: ${view.players.length} players, ${view.game!.me.hand.length} visible hand cards, penalty ${view.game!.pending}`);
  }
}
