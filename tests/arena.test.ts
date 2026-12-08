import assert from 'node:assert/strict';
import { fan, seatLayout } from '../src/lib/arena-layout';
for (let n = 1; n <= 9; n++) {
  const s = seatLayout(n);
  assert.equal(s.length, n);
  assert.equal(new Set(s.map((p) => `${p.x},${p.y}`)).size, n);
  s.forEach((p, i) => { assert.ok(p.x >= 9 && p.x <= 91 && p.y <= 50); if (i) assert.ok(p.x > s[i - 1].x); });
}
assert.equal(fan(0, 1).rotate, 0);
assert.equal(fan(0, 40).rotate, -14);
assert.equal(fan(39, 40).rotate, 14);
console.log('arena layout ok');
