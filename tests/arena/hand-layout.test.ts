import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HAND_FAN_CAPACITY, planHand } from '../../src/lib/hand-layout';

test('one fan through 18 cards, second fan through 36, and a safe third when needed',()=>{
  for(const [count,layers] of [[0,1],[1,1],[10,1],[18,1],[19,2],[24,2],[34,2],[36,2],[37,3],[39,3]]) {
    const plan=planHand(count);
    assert.equal(plan.layers,layers);
    assert.equal(plan.slots.length,count);
    assert.equal(plan.largestGaps,Math.max(0,Math.min(count,HAND_FAN_CAPACITY)-1));
    for(let row=0;row<layers;row++) {
      const slots=plan.slots.filter(s=>s.layer===row);
      assert.ok(slots.length<=18);
      slots.forEach((slot,i)=>{
        assert.equal(slot.indexInLayer,i);
        assert.equal(slot.gaps,slots.length-1);
        assert.ok(Math.abs(slot.angle)<=17.0000001);
      });
      if(slots.length)assert.ok(Math.abs(slots[0].angle+slots.at(-1)!.angle)<1e-8);
    }
    assert.equal(new Set(plan.slots.map(s=>s.z)).size,count);
    assert.ok(plan.slots.every(s=>s.layer===0||s.z<plan.slots[0].z));
  }
});

test('rear layer can disappear without changing surviving card slot indices',()=>{
  const front=planHand(18).slots,back=planHand(19).slots;
  assert.deepEqual(front.map(({z,...s})=>s),back.slice(0,18).map(({z,...s})=>s));
  assert.equal(back[18].layer,1);
  assert.equal(back[18].angle,0);
});
