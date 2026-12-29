import assert from 'node:assert/strict';
import { test } from 'node:test';
import { arenaCursor, readArenaEvents } from '../../src/lib/arena-events';
import type { GameView, GameEvent } from '../../src/lib/engine/types';
const event = (n:number,type='draw'):GameEvent => ({n,type,text:type,player:'p1'});
const game=(events:GameEvent[], turn=3, round=1, phase:GameView['phase']='play')=>({events,turn,round,phase} as GameView);
test('same-revision poll duplicates no event',()=>{
  const old=game([event(1),event(2)]);
  assert.deepEqual(readArenaEvents(arenaCursor(old),structuredClone(old)).fresh,[]);
});
test('only newest movement selected from several confirmed events',()=>{
  const old=game([event(1)]);
  const next=game([event(1),event(2),event(3),event(4,'penalty')],4);
  const result=readArenaEvents(arenaCursor(old),next);
  assert.equal(result.movement?.n,3);
  assert.equal(result.fresh.length,3);
});
test('same-number rematch resets cursor, then new moves play normally',()=>{
  const old=game([event(40,'win')],22,1,'over');
  const next=game([event(1,'start')],0);
  const reset=readArenaEvents(arenaCursor(old),next);
  assert.ok(reset.reset);assert.deepEqual(reset.fresh,[]);
  assert.equal(readArenaEvents(reset.next,game([event(1,'start'),event(2)],1)).movement?.n,2);
});
test('truncated event history suppresses backlog',()=>{
  const old=game([event(3)]);
  assert.equal(readArenaEvents(arenaCursor(old),game([event(16),event(17)],8)).gap,true);
});

test('action cues use only the latest server-confirmed motion, not prior exchanges',()=>{
  const old=game([event(1)]);
  const swap:GameEvent={...event(3,'swap'),motion:{kind:'swap',transfers:[{from:'p1',to:'p2'},{from:'p2',to:'p1'}]}};
  const next=game([event(1),event(2),swap],4);
  assert.equal(readArenaEvents(arenaCursor(old),next).action?.n,3);
  assert.equal(readArenaEvents(arenaCursor(old),game([...next.events,event(4)],5)).action,undefined);
  assert.equal(readArenaEvents(arenaCursor(next),next).action,undefined);
});
test('legacy events, sequence gaps and stale stack totals cannot trigger a special cue',()=>{
  const old=game([event(1)]);
  const stack:GameEvent={...event(2,'penalty'),motion:{kind:'stack',added:4,total:6}};
  const next={...game([event(1),stack],4),pending:6};
  assert.equal(readArenaEvents(arenaCursor(old),next).action?.motion?.kind,'stack');
  assert.equal(readArenaEvents(arenaCursor(old),{...next,pending:0}).action,undefined);
  assert.equal(readArenaEvents(arenaCursor(old),{...next,events:[{...stack,n:10}]}).action,undefined);
  assert.equal(readArenaEvents(arenaCursor(old),game([event(1),event(2,'swap')],4)).action,undefined);
});
test('penalty draw replaces generic movement on the same event',()=>{
  const old=game([event(1)]);
  const draw:GameEvent={...event(2),motion:{kind:'penalty-draw',count:12,player:'p1'}};
  const r=readArenaEvents(arenaCursor(old),game([event(1),draw],4));
  assert.equal(r.action?.n,r.movement?.n);
});

import { cinematicCue, mercyRisk, newMercyRisks } from '../../src/lib/prism-cinematic';
import type { Card, Color } from '../../src/lib/engine/types';
test('cinematic impact scales with confirmed penalty card and wild colour',()=>{
  const old=game([event(1)]);
  const kinds: [Card['kind'], number, Color|null][]=[['draw2',2,'red'],['draw4',4,'red'],['wildRev4',4,null],['wild6',6,null],['wild10',10,null]];
  for(const [kind,strength,color] of kinds){
    const card={id:8,kind,color} as Card;
    const next={...game([event(1),{...event(2,'play'),card}],4),top:card,color:color??'blue'} as GameView;
    assert.deepEqual(cinematicCue(arenaCursor(old),next),{n:2,kind:color?'penalty':'wild-penalty',color:next.color,strength});
    assert.equal(cinematicCue(arenaCursor(next),next),null);
    assert.equal(cinematicCue(arenaCursor(old),{...next,events:[{...event(15,'play'),card}]}),null);
    assert.equal(cinematicCue(arenaCursor(old),{...next,phase:'over'}),null);
    assert.equal(cinematicCue(arenaCursor(old),{...next,round:2}),null);
    assert.equal(cinematicCue(arenaCursor(old),{...next,events:[...next.events,event(3)]}),null);
  }
});
test('immediate non-stacking penalty can animate the confirmed play, not a later draw alone',()=>{
  const card={id:8,kind:'draw4',color:'red'} as Card;
  const old=game([event(1)]);
  const play={...event(2,'play'),card};
  const draw:GameEvent={...event(3),motion:{kind:'penalty-draw',count:4,player:'p1'}};
  const next={...game([event(1),play,draw],4),top:card,color:'red'} as GameView;
  assert.equal(cinematicCue(arenaCursor(old),next)?.strength,4);
  assert.equal(cinematicCue(arenaCursor(game([event(1),play])),next),null);
});
test('roulette opening and chosen colour lock follow authoritative phase transition',()=>{
  const card={id:9,kind:'roulette',color:null} as Card;
  const old=game([event(1)]);
  const roulette={...game([event(1),{...event(2,'play'),card}],4,1,'roulette'),top:card,color:'red'} as GameView;
  const next={...roulette,events:[...roulette.events,event(3)],phase:'play',color:'green'} as GameView;
  assert.equal(cinematicCue(arenaCursor(old),roulette)?.kind,'roulette-open');
  assert.deepEqual(cinematicCue(arenaCursor(roulette),next),{n:3,kind:'roulette-resolve',color:'green',strength:0});
  assert.equal(cinematicCue(arenaCursor(next),next),null);
});
test('mercy warnings use room settings, only transition into danger once',()=>{
  assert.equal(mercyRisk(19,false,25),undefined);
  assert.equal(mercyRisk(20,false,25),'warning');
  assert.equal(mercyRisk(23,false,25),'critical');
  assert.equal(mercyRisk(25,false,25),undefined);
  assert.equal(mercyRisk(24,true,25),undefined);
  assert.equal(mercyRisk(35,false,40),'warning');
  assert.deepEqual(newMercyRisks(new Map([['p1','warning']]),new Map([['p1','critical'],['p2','warning']])),['p1','p2']);
  assert.deepEqual(newMercyRisks(new Map([['p1','critical']]),new Map([['p1','warning']])),[]);
});
