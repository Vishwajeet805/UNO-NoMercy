/** Test-only fixtures from the actual engine. No production fake data/routes. */
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GameTable } from '../../src/components/GameTable';
import { prismSeats } from '../../src/components/PrismArena';
import { newGame, viewFor, autoMove, playCard, drawAction, chooseRouletteColor, totalCards, type Rng, type GameState } from '../../src/lib/engine/engine';
import { DEFAULT_SETTINGS, type Card } from '../../src/lib/engine/types';
import type { RoomView } from '../../src/lib/api-types';

function rngFor(seed:number):Rng {
  let x=seed>>>0;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};
}
function room(s:GameState,code:string,playerId=s.players[s.cur].id):RoomView {
  const p=s.players.find(x=>x.id===playerId)!;
  const players=s.players.map((x,i)=>({id:x.id,nickname:x.name,ready:true,isHost:i===0,connected:true,seat:i,games:0,wins:0,points:0,knockouts:0}));
  return {code,status:'playing',hostId:s.players[0].id,settings:s.settings,rev:1,players,me:{id:p.id,isHost:p.id===s.players[0].id},game:viewFor(s,p.id),history:[],idleMs:0,currentConnected:true};
}
type Mode='play'|'waiting'|'penalty'|'dense'|'roulette'|'over'|'spectating';
function scene(n:number,code:string,mode:Mode='play'):RoomView {
  for(let seed=1;seed<=100;seed++) {
    const rng=rngFor(seed*101+n);
    const s=newGame({players:Array.from({length:n},(_,i)=>({id:'p'+i,name:['Alex','Rahul','Priya','Riya','Kabir','Anaya'][i]})),settings:{...DEFAULT_SETTINGS,mercyLimit:35},rng});
    for(let i=0;i<1000;i++) {
      if(mode==='over'&&(s.phase==='over'||s.phase==='matchOver'))return room(s,code);
      if(mode==='roulette'&&s.phase==='roulette')return room(s,code);
      if(s.phase==='play'&&s.turn>0) {
        const eliminated=s.players.find(p=>p.eliminated);
        if(mode==='spectating'&&eliminated)return room(s,code,eliminated.id);
        if(mode==='waiting')return room(s,code,s.players.find(p=>p.id!==s.players[s.cur].id&&!p.eliminated)!.id);
        if(mode==='play'||(mode==='penalty'&&s.pending>0&&s.players[s.cur].hand.length>=13)||(mode==='dense'&&s.players[s.cur].hand.length>=22))return room(s,code);
      }
      if(s.phase!=='play'&&s.phase!=='roulette')break;
      autoMove(s,s.players[s.cur].id,rng);
    }
  }
  throw new Error('Unable to construct deterministic scene: '+code);
}
export const fixtures={
  duel:scene(2,'DUEL22'),
  waiting:scene(2,'WAIT22','waiting'),
  trio:scene(3,'TRIO33'),
  four:scene(4,'FOUR44'),
  five:scene(5,'FIVE55'),
  table:scene(6,'TABLE6'),
  penalty:scene(6,'STACK6','penalty'),
  dense:scene(6,'DENSE6','dense'),
  roulette:scene(6,'ROUL66','roulette'),
  spectating:scene(6,'SPEC66','spectating'),
  result:scene(6,'RESULT','over'),
};
/** Exact boundary counts using one seeded deck; no fake production views.
 * Deal the chosen number of real cards to the current player, maintaining
 * the 168-card invariant. The same ordered prefix survives hand updates. */
function handScene(count:number):RoomView {
  const rng=rngFor(20261229);
  const s=newGame({players:Array.from({length:6},(_,i)=>({id:'p'+i,name:['Alex','Rahul','Priya','Riya','Kabir','Anaya'][i]})),
    settings:{...DEFAULT_SETTINGS,mercyLimit:40,sevenZero:false},rng});
  const pool=[...s.draw,...s.players.flatMap(p=>p.hand)];
  const target=s.players[s.cur];
  target.hand=pool.splice(0,count);
  for(const p of s.players)if(p!==target)p.hand=pool.splice(0,7);
  s.draw=pool;
  s.turn=1;
  assert.equal(s.draw.length+s.discard.length+s.players.reduce((n,p)=>n+p.hand.length,0),168);
  return room(s,'HANDQA');
}

/** Actual rule-driven before/after snapshots used by the animation harness.
 * Every card is allocated exactly once from a seeded 168-card deck. */
function actionScene(mode:'swap'|'rotate'|'stack'|'penalty-draw', n:number,dir:1|-1=1,eliminate=false) {
  const rng=rngFor(20261230+n+dir);
  const s=newGame({players:Array.from({length:n},(_,i)=>({id:'p'+i,name:['Alex','Rahul','Priya','Riya','Kabir','Anaya'][i]})),
    settings:{...DEFAULT_SETTINGS,mercyLimit:35},rng});
  const pool=[...s.discard,...s.draw,...s.players.flatMap(p=>p.hand)];
  const take=(pred:(c:Card)=>boolean)=>{
    const idx=pool.findIndex(pred);assert.ok(idx>=0);return pool.splice(idx,1)[0];
  };
  const number=(value:number)=>take(c=>c.kind==='number'&&c.color==='red'&&c.value===value);
  const first=mode==='swap'?number(7):mode==='rotate'?number(0):take(c=>c.kind==='draw2'&&c.color==='red');
  const second=mode==='stack'||mode==='penalty-draw'?take(c=>c.kind==='draw4'&&c.color==='blue'):undefined;
  s.discard=[number(5)];s.color='red';s.cur=0;s.dir=dir;s.turn=1;
  s.players.forEach((p,i)=>{p.hand=i===0?[first,...pool.splice(0,6)]:i===1&&second?[second,...pool.splice(0,6)]:pool.splice(0,7);});
  if(eliminate){const p=s.players[2];p.eliminated=true;s.setAside.push(...p.hand);p.hand=[];}
  s.draw=pool;
  assert.equal(totalCards(s),168);
  const view=()=>structuredClone(room(s,'ACTION','p0'));
  if(mode==='stack'||mode==='penalty-draw'){
    playCard(s,'p0',first.id,{},rng);
    if(mode==='penalty-draw')playCard(s,'p1',second!.id,{},rng);
  }
  const before=view();
  if(mode==='swap')playCard(s,'p0',first.id,{target:'p'+(n-1)},rng);
  else if(mode==='rotate')playCard(s,'p0',first.id,{},rng);
  else if(mode==='stack')playCard(s,'p1',second!.id,{},rng);
  else drawAction(s,s.players[s.cur].id,rng);
  assert.equal(totalCards(s),168);
  const after=view();
  const motion=after.game!.events.findLast(e=>!!e.motion)?.motion;
  assert.equal(motion?.kind,mode);
  return {before,after};
}
const actionFixtures=()=>({
  'swap-duel':actionScene('swap',2),
  'swap-table':actionScene('swap',6),
  'rotate-clockwise':actionScene('rotate',6),
  'rotate-counterclockwise':actionScene('rotate',6,-1,true),
  'stack':actionScene('stack',4),
  'penalty-draw':actionScene('penalty-draw',4),
});
/** Cinematics replay confirmed actions on a conserved, seeded deck. */
function cinematicScene(kind:Card['kind'], mode:'play'|'resolve'|'warning'|'critical'|'direct'='play', viewer='p0') {
  const rng=rngFor(3421);
  const s=newGame({players:['Alex','Rahul','Priya','Riya'].map((name,i)=>({id:'p'+i,name})),
    settings:{...DEFAULT_SETTINGS,mercyLimit:25,stacking:mode!=='direct'},rng});
  const pool=[...s.discard,...s.draw,...s.players.flatMap(p=>p.hand)];
  const take=(pred:(c:Card)=>boolean)=>{const i=pool.findIndex(pred);assert.ok(i>=0);return pool.splice(i,1)[0];};
  const first=take(c=>c.kind===kind&&(c.color===null||c.color==='red'));
  s.discard=[take(c=>c.kind==='number'&&c.color==='red'&&c.value===5)];
  const green=take(c=>c.color==='green');
  const blue=take(c=>c.color==='blue');
  s.color='red';s.cur=0;s.dir=1;s.turn=1;
  s.players.forEach((p,i)=>{p.hand=i===0?[first,...pool.splice(0,6)]:pool.splice(0,i===1&&mode==='warning'?17:i===1&&mode==='critical'?19:7);});
  s.draw=[...pool,green,blue];
  const view=()=>structuredClone(room(s,'CINEQA',viewer));
  if(mode==='resolve'||mode==='warning'||mode==='critical')playCard(s,'p0',first.id,{color:'blue'},rng);
  const before=view();
  if(mode==='resolve')chooseRouletteColor(s,'p1','green',rng);
  else if(mode==='warning'||mode==='critical')drawAction(s,'p1',rng);
  else playCard(s,'p0',first.id,{color:'blue'},rng);
  assert.equal(totalCards(s),168);
  return {before,after:view()};
}
const cinematicFixtures=()=>({
  draw2:cinematicScene('draw2'),draw4:cinematicScene('draw4'),reverse4:cinematicScene('wildRev4'),
  wild6:cinematicScene('wild6'),wild10:cinematicScene('wild10'),
  'direct-draw':cinematicScene('draw4','direct'),
  'roulette-open':cinematicScene('roulette'),'roulette-resolve':cinematicScene('roulette','resolve'),
  'mercy-warning':cinematicScene('draw4','warning'),'mercy-critical':cinematicScene('draw4','critical','p1'),
});
export { cinematicFixtures };
/** Actual last move snapshots; choose the viewer only after the server has
 * computed its winner. Score targets and knockouts are not fabricated. */
function finaleScene(mode:'host-win'|'guest-win'|'host-loss'|'knockout'|'match-win'|'next-round') {
  for(let seed=1;seed<=80;seed++){
    const rng=rngFor(seed*337+19);
    const target=mode==='match-win'||mode==='next-round'?1000:0;
    const players=Array.from({length:6},(_,i)=>({id:'p'+i,name:['Alex','Rahul','Priya','Riya','Kabir','Anaya'][i]}));
    const s=newGame({players,settings:{...DEFAULT_SETTINGS,mercyLimit:mode==='knockout'?16:35,scoreTarget:target},rng,
      scores:mode==='match-win'?Object.fromEntries(players.map(p=>[p.id,999])):undefined});
    for(let i=0;i<1500&&(s.phase==='play'||s.phase==='roulette');i++){
      const previous=structuredClone(s);
      autoMove(s,s.players[s.cur].id,rng);
      if(!s.winner)continue;
      const winner=s.players.find(p=>p.id===s.winner)!;
      const host=s.players[0];
      const eliminated=s.players.find(p=>p.id!==host.id&&p.eliminated);
      const viewer=mode==='host-win'||mode==='match-win'||mode==='next-round'?(winner.id===host.id?host:undefined)
        :mode==='guest-win'?(winner.id!==host.id?winner:undefined)
        :mode==='host-loss'?(winner.id!==host.id?host:undefined):eliminated;
      const finalPhase=viewFor(s,winner.id).phase;
      if(!viewer||mode==='next-round'&&finalPhase!=='over'||mode==='match-win'&&finalPhase!=='matchOver')break;
      assert.equal(totalCards(s),168);
      return {before:room(previous,'FINALE',viewer.id),after:room(s,'FINALE',viewer.id)};
    }
  }
  throw new Error('Unable to construct finale '+mode);
}
function turnScene(mine:boolean) {
  const rng=rngFor(2311);
  const s=newGame({players:['Alex','Rahul','Priya','Riya'].map((name,i)=>({id:'p'+i,name})),settings:DEFAULT_SETTINGS,rng});
  for(let i=0;i<80;i++){
    const previous=structuredClone(s);
    autoMove(s,s.players[s.cur].id,rng);
    if(s.phase==='play'&&previous.cur!==s.cur&&previous.players[previous.cur].id!==s.players[s.cur].id){
      const player=mine?s.players[s.cur].id:previous.players[previous.cur].id;
      return {before:room(previous,'TURNQA',player),after:room(s,'TURNQA',player)};
    }
  }
  throw new Error('No turn transition');
}
const finaleFixtures=()=>({
  'host-win':finaleScene('host-win'),'guest-win':finaleScene('guest-win'),
  'host-loss':finaleScene('host-loss'),'knockout':finaleScene('knockout'),
  'match-win':finaleScene('match-win'),'next-round':finaleScene('next-round'),
  'turn-mine':turnScene(true),'turn-other':turnScene(false),
});
export function renderFixture(view:RoomView) {
  return renderToStaticMarkup(<GameTable view={view} act={async()=>true} notify={()=>{}} pendingAction={null}/>);
}
if(process.argv.includes('--cinematics-json'))process.stdout.write(JSON.stringify(cinematicFixtures()));
else if(process.argv.includes('--finales-json'))process.stdout.write(JSON.stringify(finaleFixtures()));
else if(process.argv.includes('--actions-json'))process.stdout.write(JSON.stringify(actionFixtures()));
else if(process.argv.includes('--hands-json'))process.stdout.write(JSON.stringify(Object.fromEntries([1,7,10,17,18,19,24,34,36,37,39].map(count=>[count,handScene(count)]))));
else if(process.argv.includes('--json'))process.stdout.write(JSON.stringify(fixtures));
else if(process.argv.includes('--markup'))process.stdout.write(JSON.stringify(Object.fromEntries(Object.entries(fixtures).map(([name,view])=>[name,renderFixture(view)]))));
else {
  for(let n=1;n<=5;n++)assert.equal(new Set(prismSeats(n)).size,n);
  for(const [name,view] of Object.entries(fixtures)) {
    const html=renderFixture(view);
    assert.match(html,/game-arena-prism/);
    assert.match(html,/prism-environment/);assert.match(html,/prism-direction/);
    assert.match(html,/arena-draw-stack/);assert.match(html,/arena-discard-stack/);
    assert.doesNotMatch(html,/table-camera|table-depth|felt arena-table/);
    assert.match(html,/arena-pile-tilt draw-tilt/);assert.match(html,/arena-pile-tilt discard-tilt/);
    assert.match(html,new RegExp(view.game!.dir===1?'Clockwise':'Counter-clockwise'));
    assert.equal((html.match(/sz-hand c-/g)||[]).length,view.game!.me.hand.length);
    if(view.game!.pending>0)assert.match(html,new RegExp('aria-label="Penalty '+view.game!.pending+'"'));
    if(name==='roulette'||name==='result')assert.match(html,/<dialog/);
    assert.equal((html.match(/tabindex="0"/gi)||[]).length,view.game!.me.playable.length);
    assert.equal((html.match(/class="opponent-seat /g)||[]).length,view.players.length-1);
    assert.equal((html.match(/data-prism-player="/g)||[]).length,view.players.length);
    // On a play/spectate fixture, every opponent mini-card is a back — never a face.
    const opponentArea=html.split('aria-label="Opponents"')[1].split('aria-label="Draw and discard piles"')[0];
    assert.doesNotMatch(opponentArea,/sz-xs c-/);
    assert.match(html,/aria-label="Your hand"/);assert.match(html,/aria-label="Draw pile,/);
    assert.match(html,/aria-live="polite"/);
    if(name==='waiting')assert.match(html,/data-turn="other"/);
    if(name==='spectating')assert.match(html,/Spectating/);
    if(name==='dense'){assert.match(html,/data-fan="true"/);assert.match(html,/data-layers="2"/);}
    console.log(`PASS ${name}: ${view.players.length} players, ${view.game!.me.hand.length} visible cards, penalty ${view.game!.pending}`);
  }
}
