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
