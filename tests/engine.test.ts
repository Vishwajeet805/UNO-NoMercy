import assert from 'node:assert/strict';
import {
  GameError,
  GameState,
  Rng,
  autoMove,
  buildDeck,
  callUno,
  canPlay,
  catchUno,
  chooseRouletteColor,
  drawAction,
  newGame,
  playCard,
  totalCards,
  viewFor,
} from '../src/lib/engine/engine';
import { COLORS, Card, DEFAULT_SETTINGS, Kind, Settings } from '../src/lib/engine/types';

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('FAIL  ' + name);
    throw e;
  }
};

// deterministic rng for reproducible tests
function lcg(seed: number): Rng {
  let x = seed >>> 0;
  return (n) => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x % n;
  };
}

let nextId = 1000;
const mk = (kind: Kind, color: Card['color'], value: number | null = null): Card => ({ id: nextId++, kind, color, value });
const num = (color: Card['color'], v: number) => mk('number', color, v);

function game(n: number, settings: Partial<Settings> = {}, seed = 1): GameState {
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const s = newGame({ players, settings: { ...DEFAULT_SETTINGS, ...settings }, rng: lcg(seed) });
  s.cur = 0;
  return s;
}
/** Replace a player's hand and the top card/colour with a known setup (cards moved in/out of the draw pile). */
function setup(s: GameState, hands: Card[][], top: Card) {
  s.players.forEach((p, i) => (p.hand = hands[i] ?? [num('red', 1), num('red', 2), num('red', 3)]));
  s.discard = [top];
  s.color = top.color ?? 'red';
  s.pending = 0;
  s.pendingMin = 0;
}
const throws = (fn: () => void) => assert.throws(fn, GameError);

console.log('Deck');
test('has exactly 168 cards with the documented split', () => {
  const d = buildDeck();
  assert.equal(d.length, 168);
  const count = (k: Kind) => d.filter((c) => c.kind === k).length;
  assert.equal(count('number'), 80);
  assert.equal(count('skip'), 12);
  assert.equal(count('reverse'), 12);
  assert.equal(count('draw2'), 12);
  assert.equal(count('draw4'), 12);
  assert.equal(count('discardAll'), 12);
  assert.equal(count('skipAll'), 8);
  assert.equal(count('wildRev4'), 8);
  assert.equal(count('wild6'), 4);
  assert.equal(count('wild10'), 4);
  assert.equal(count('roulette'), 4);
  assert.equal(new Set(d.map((c) => c.id)).size, 168);
});
test('deal: 7 cards each, starter is a number card, 168 cards total', () => {
  for (let n = 2; n <= 6; n++) {
    const s = game(n, {}, n);
    s.players.forEach((p) => assert.equal(p.hand.length, 7));
    assert.equal(s.discard[0].kind, 'number');
    assert.equal(totalCards(s), 168);
  }
});
test('starting deal cannot eliminate every player at the mercy limit', () => {
  throws(() => game(3, { handSize: 10, mercyLimit: 10 }));
  const s = game(3, { handSize: 9, mercyLimit: 10 });
  assert.ok(s.players.every(p => p.hand.length < s.settings.mercyLimit));
});

console.log('Matching & basic actions');
test('colour / number / symbol matching; wilds always playable', () => {
  const s = game(3);
  setup(s, [[num('red', 5), num('blue', 5), num('blue', 9), mk('skip', 'green'), mk('roulette', null)]], num('red', 5));
  const h = s.players[0].hand;
  assert.ok(canPlay(s, h[0]) && canPlay(s, h[1]));
  assert.ok(!canPlay(s, h[2]) && !canPlay(s, h[3]));
  assert.ok(canPlay(s, h[4]));
});
test('turn order and wrong-turn rejection', () => {
  const s = game(3);
  setup(s, [[num('red', 2), num('red', 3)], [num('red', 4), num('red', 6)], [num('red', 5), num('red', 7)]], num('red', 1));
  throws(() => playCard(s, 'p1', s.players[1].hand[0].id));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.cur, 1);
});
test('cannot play a card you do not hold or that does not match', () => {
  const s = game(3);
  setup(s, [[num('blue', 2), num('blue', 3)]], num('red', 1));
  throws(() => playCard(s, 'p0', s.players[0].hand[0].id));
  throws(() => playCard(s, 'p0', 99999));
});
test('skip, and reverse (3p)', () => {
  let s = game(4);
  setup(s, [[mk('skip', 'red'), num('red', 2)]], num('red', 1));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.cur, 2);
  s = game(4);
  setup(s, [[mk('reverse', 'red'), num('red', 2)]], num('red', 1));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.dir, -1);
  assert.equal(s.cur, 3);
});
test('reverse in a 2-player game gives another turn', () => {
  const s = game(2);
  setup(s, [[mk('reverse', 'red'), num('red', 2)]], num('red', 1));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.cur, 0);
});
test('Skip Everyone: same player plays again', () => {
  const s = game(4);
  setup(s, [[mk('skipAll', 'red'), num('red', 2)]], num('red', 1));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.cur, 0);
});

console.log('Draw rules');
test('cannot draw while holding a playable card; draws until playable otherwise', () => {
  const s = game(3);
  setup(s, [[num('red', 2), num('blue', 3)]], num('red', 1));
  throws(() => drawAction(s, 'p0'));
  s.players[0].hand = [num('blue', 3)];
  // stack the draw pile so the 3rd card drawn is playable
  s.draw = [num('red', 8), num('green', 4), num('yellow', 4)];
  drawAction(s, 'p0');
  assert.equal(s.players[0].hand.length, 4);
  assert.equal(s.cur, 0); // still their turn: they must now play the red 8
  assert.deepEqual(viewFor(s, 'p0').me.playable.length, 1);
});
test('Draw 2 stacks; victim of the stack takes the full penalty and loses the turn', () => {
  const s = game(4);
  setup(s, [[mk('draw2', 'red')], [mk('draw4', 'blue'), num('green', 1)], [mk('wild6', null), num('green', 2)], [num('green', 3), num('green', 4)]], num('red', 1));
  s.players.forEach((p) => p.hand.push(num('yellow', 0))); // keep hands non-empty after a play
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.pending, 2);
  assert.deepEqual(s.events.findLast(e=>e.type==='penalty')?.motion,{kind:'stack',added:2,total:2});
  assert.equal(s.cur, 1);
  playCard(s, 'p1', s.players[1].hand[0].id); // +4 on +2
  assert.equal(s.pending, 6);
  playCard(s, 'p2', s.players[2].hand[0].id, { color: 'green' }); // +6 on +4
  assert.equal(s.pending, 12);
  assert.deepEqual(s.events.findLast(e=>e.type==='penalty')?.motion,{kind:'stack',added:6,total:12});
  assert.equal(s.color, 'green');
  const before = s.players[3].hand.length;
  drawAction(s, 'p3');
  assert.equal(s.players[3].hand.length, before + 12);
  assert.deepEqual(s.events.findLast(e=>e.type==='draw')?.motion,{kind:'penalty-draw',count:12,player:'p3'});
  assert.equal(s.pending, 0);
  assert.equal(s.cur, 0); // p3 lost the turn
  assert.equal(totalCards(s) + 0, totalCards(s));
});
test('cannot stack a lower draw card; cannot play non-draw cards under a penalty', () => {
  const s = game(3);
  setup(s, [[mk('wild6', null), num('red', 1)], [mk('draw4', 'red'), mk('draw2', 'red'), num('red', 5)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id, { color: 'red' });
  const hand = s.players[1].hand;
  throws(() => playCard(s, 'p1', hand[1].id)); // +2 < +6
  throws(() => playCard(s, 'p1', hand[0].id)); // +4 < +6
  throws(() => playCard(s, 'p1', hand[2].id)); // number card
  assert.deepEqual(viewFor(s, 'p1').me.playable, []);
  assert.ok(viewFor(s, 'p1').me.canDraw);
});
test('equal value stacks (+4 on +4, Wild Reverse +4 on +4)', () => {
  const s = game(3);
  setup(s, [[mk('draw4', 'red'), num('red', 1)], [mk('wildRev4', null), num('red', 5)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id);
  playCard(s, 'p1', s.players[1].hand[0].id, { color: 'blue' });
  assert.equal(s.pending, 8);
  assert.equal(s.dir, -1);
  assert.equal(s.cur, 0); // reversed back to p0
});
test('Wild Reverse Draw 4 in 2-player: you face the penalty and can stack it back', () => {
  const s = game(2);
  setup(s, [[mk('wildRev4', null), num('red', 1)], [mk('wild6', null), num('red', 5)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id, { color: 'green' });
  assert.equal(s.cur, 0);
  assert.equal(s.pending, 4);
  const before = s.players[0].hand.length;
  drawAction(s, 'p0');
  assert.equal(s.players[0].hand.length, before + 4);
  assert.equal(s.cur, 1);
});
test('stacking off: penalty applies immediately', () => {
  const s = game(3, { stacking: false });
  setup(s, [[mk('draw4', 'red'), num('red', 1)], [num('red', 5)], [num('red', 6)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.players[1].hand.length, 5);
  assert.equal(s.cur, 2);
  assert.equal(s.pending, 0);
});

console.log('Wild cards');
test('colour choice is required and applied for Wild Draw 10', () => {
  const s = game(3);
  setup(s, [[mk('wild10', null), num('red', 1)]], num('red', 2));
  throws(() => playCard(s, 'p0', s.players[0].hand[0].id));
  playCard(s, 'p0', s.players[0].hand[0].id, { color: 'yellow' });
  assert.equal(s.color, 'yellow');
  assert.equal(s.pending, 10);
});
test('Color Roulette: victim picks, draws until that colour (wilds do not count), loses turn', () => {
  const s = game(3);
  setup(s, [[mk('roulette', null), num('red', 1)], [num('red', 5)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.phase, 'roulette');
  assert.equal(s.cur, 1);
  assert.equal(viewFor(s, 'p1').me.mustChooseRouletteColor, true);
  throws(() => drawAction(s, 'p1'));
  throws(() => chooseRouletteColor(s, 'p2', 'blue'));
  s.draw = [num('blue', 9), mk('wild6', null), num('red', 4), num('green', 1)]; // top = end
  chooseRouletteColor(s, 'p1', 'blue');
  // reveals green1, red4, wild6 (no count), blue9 stops it -> 4 cards
  assert.equal(s.players[1].hand.length, 1 + 4);
  assert.equal(s.color, 'blue');
  assert.equal(s.phase, 'play');
  assert.equal(s.cur, 2);
});
test('Discard All dumps same-colour cards; extras go under it', () => {
  const s = game(3);
  setup(s, [[mk('discardAll', 'red'), num('red', 1), num('red', 3), num('blue', 4)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.players[0].hand.length, 1);
  assert.equal(s.discard[s.discard.length - 1].kind, 'discardAll');
  assert.equal(s.discard.length, 4);
  assert.equal(s.cur, 1);
});
test('Discard All with only that colour wins the round', () => {
  const s = game(3);
  setup(s, [[mk('discardAll', 'red'), num('red', 1), num('red', 3)], [num('blue', 4)], [mk('wild10', null)]], num('red', 2));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p0');
  assert.equal(s.roundPoints, 4 + 50);
});

console.log('7 and 0');
test('7 swaps hands with a chosen player; target required', () => {
  const s = game(3);
  setup(s, [[num('red', 7), num('red', 1), num('red', 2)], [num('blue', 1)], [num('blue', 2), num('blue', 3)]], num('red', 5));
  throws(() => playCard(s, 'p0', s.players[0].hand[0].id));
  throws(() => playCard(s, 'p0', s.players[0].hand[0].id, { target: 'p0' }));
  playCard(s, 'p0', s.players[0].hand[0].id, { target: 'p2' });
  assert.equal(s.players[0].hand.length, 2);
  assert.equal(s.players[2].hand.length, 2);
  assert.equal(s.players[0].hand[0].color, 'blue');
  const motion={kind:'swap',transfers:[{from:'p0',to:'p2'},{from:'p2',to:'p0'}]};
  assert.deepEqual(s.events.findLast(e=>e.type==='swap')?.motion,motion);
  assert.deepEqual(viewFor(s,'p1').events.findLast(e=>e.type==='swap')?.motion,motion);
  assert.equal(s.cur, 1);
});
test('0 rotates every hand in the direction of play', () => {
  const s = game(3);
  setup(s, [[num('red', 0), num('red', 1)], [num('blue', 1)], [num('green', 2), num('green', 3)]], num('red', 5));
  playCard(s, 'p0', s.players[0].hand[0].id);
  // p0's remaining [red1] -> p1, p1's [blue1] -> p2, p2's [green2,green3] -> p0
  assert.equal(s.players[1].hand[0].color, 'red');
  assert.equal(s.players[2].hand[0].color, 'blue');
  assert.equal(s.players[0].hand.length, 2);
  assert.deepEqual(s.events.findLast(e=>e.type==='rotate')?.motion,{kind:'rotate',transfers:[
    {from:'p0',to:'p1'},{from:'p1',to:'p2'},{from:'p2',to:'p0'},
  ]});
});
test('rotation motion follows counter-clockwise active seats and excludes eliminated players',()=>{
  const s=game(4);
  setup(s,[[num('red',0),num('red',1)],[num('blue',1)],[num('green',2)],[num('yellow',3)]],num('red',5));
  s.dir=-1;
  s.players[2].eliminated=true;
  s.players[2].hand=[];
  playCard(s,'p0',s.players[0].hand[0].id);
  assert.deepEqual(s.events.findLast(e=>e.type==='rotate')?.motion,{kind:'rotate',transfers:[
    {from:'p0',to:'p3'},{from:'p3',to:'p1'},{from:'p1',to:'p0'},
  ]});
  assert.equal(s.players[3].hand[0].color,'red');
});
test('7/0 do nothing special when the host turns the rule off', () => {
  const s = game(3, { sevenZero: false });
  setup(s, [[num('red', 7), num('red', 1)], [num('blue', 1)], [num('green', 2)]], num('red', 5));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.players[1].hand[0].color, 'blue');
});
test('playing your last card as a 7 wins without needing a target', () => {
  const s = game(3);
  setup(s, [[num('red', 7)], [num('blue', 1)], [num('blue', 2)]], num('red', 5));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.winner, 'p0');
});

console.log('Mercy rule');
test('reaching 25 cards knocks you out; last player standing wins (+250 each)', () => {
  const s = game(2);
  setup(s, [[num('red', 1), num('red', 2)], [mk('draw2', 'red'), ...Array.from({ length: 22 }, () => num('blue', 3))]], num('red', 9));
  s.cur = 0;
  playCard(s, 'p0', s.players[0].hand[0].id); // p0 plays red1, p1 to move
  assert.equal(s.cur, 1);
  // p1 holds 23 cards. Give p0 a +2 to force p1 over 25: drawing 2 -> 25
  s.players[0].hand.push(mk('draw2', 'red'));
  s.cur = 0;
  s.discard = [num('red', 9)];
  s.color = 'red';
  playCard(s, 'p0', s.players[0].hand.find((c) => c.kind === 'draw2')!.id);
  drawAction(s, 'p1');
  assert.ok(s.players[1].eliminated);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'p0');
  assert.equal(s.roundPoints, 250);
});
test('knocked-out cards are set aside and returned on reshuffle; turn order skips them', () => {
  const s = game(3);
  setup(s, [[mk('draw2', 'red'), num('red', 1)], Array.from({ length: 23 }, () => num('blue', 3)), [num('green', 1), num('green', 2)]], num('red', 9));
  playCard(s, 'p0', s.players[0].hand[0].id);
  drawAction(s, 'p1'); // 23 + 2 = 25 -> out
  assert.ok(s.players[1].eliminated);
  assert.equal(s.setAside.length, 25);
  assert.equal(s.cur, 2); // p1 gone, straight to p2 (no double-skip)
  // empty draw pile: the discard pile (minus the top card) and the set-aside hand are reshuffled together
  s.setAside = [num('red', 9), num('blue', 3)];
  s.draw = [];
  s.discard = [num('red', 1), num('red', 2), num('red', 4)];
  s.color = 'red';
  s.players[2].hand = [num('blue', 5)];
  const before = totalCards(s);
  drawAction(s, 'p2');
  assert.equal(s.setAside.length, 0);
  assert.equal(totalCards(s), before);
  assert.ok(s.players[2].hand.length >= 2);
});

console.log('UNO call');
test('catching a missed UNO costs 2 cards; calling UNO protects you', () => {
  let s = game(3);
  setup(s, [[num('red', 1), num('red', 2)], [num('red', 4)], [num('red', 5)]], num('red', 9));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.unoVuln, 'p0');
  catchUno(s, 'p2');
  assert.equal(s.players[0].hand.length, 3);
  s = game(3);
  setup(s, [[num('red', 1), num('red', 2)], [num('red', 4)], [num('red', 5)]], num('red', 9));
  callUno(s, 'p0');
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.unoVuln, null);
  throws(() => catchUno(s, 'p2'));
});
test('window closes once the next player acts', () => {
  const s = game(3);
  setup(s, [[num('red', 1), num('red', 2)], [num('red', 4), num('red', 3), num('red', 8)], [num('red', 5)]], num('red', 9));
  playCard(s, 'p0', s.players[0].hand[0].id);
  playCard(s, 'p1', s.players[1].hand[0].id);
  throws(() => catchUno(s, 'p2'));
});

console.log('Security / views');
test('rejected draw does not close another player’s UNO catch window', () => {
  const s = game(3);
  setup(s, [[num('red', 2), num('blue', 3)], [num('green', 9)]], num('red', 1));
  s.unoVuln = 'p1';
  const before = JSON.stringify(s);
  throws(() => drawAction(s, 'p0'));
  assert.equal(JSON.stringify(s), before);
  catchUno(s, 'p0', lcg(1));
  assert.equal(s.unoVuln, null);
});
test('duplicate UNO declarations are rejected without changing event sequence or state', () => {
  const s = game(3);
  setup(s, [[num('red', 2), num('blue', 3)]], num('red', 1));
  callUno(s, 'p0');
  const before = JSON.stringify(s);
  throws(() => callUno(s, 'p0'));
  assert.equal(JSON.stringify(s), before);
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.unoVuln, null, 'valid declaration still protects one-card hand');
});
test("a player's view never contains other hands or the draw pile", () => {
  const s = game(4);
  const v = viewFor(s, 'p1');
  const json = JSON.stringify(v);
  for (const p of s.players) {
    if (p.id === 'p1') continue;
    for (const c of p.hand) assert.ok(!json.includes(`"id":${c.id},`) || v.top.id === c.id || v.me.hand.some((m) => m.id === c.id));
  }
  assert.equal(v.me.hand.length, 7);
  assert.equal(v.players.length, 4);
  assert.ok(!('draw' in v));
});
test('no actions after the round is over', () => {
  const s = game(3);
  setup(s, [[num('red', 1)], [num('red', 2)], [num('red', 3)]], num('red', 9));
  playCard(s, 'p0', s.players[0].hand[0].id);
  assert.equal(s.phase, 'over');
  throws(() => drawAction(s, 'p1'));
  throws(() => playCard(s, 'p1', s.players[1].hand[0].id));
});

console.log('Simulation (random full games, all invariants)');
function simulate(n: number, settings: Partial<Settings>, seed: number) {
  const rng = lcg(seed);
  const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i }));
  const s = newGame({ players, settings: { ...DEFAULT_SETTINGS, ...settings }, rng });
  let steps = 0;
  while (s.phase !== 'over' && s.phase !== 'matchOver') {
    if (++steps > 6000) throw new Error(`game did not finish (n=${n}, seed=${seed})`);
    const cp = s.players[s.cur];
    assert.ok(!cp.eliminated, 'current player is eliminated');
    const roll = rng(20);
    try {
      if (roll === 0 && s.unoVuln) catchUno(s, s.players[(s.cur + 1) % n].id, rng);
      else if (roll === 1 && cp.hand.length <= 2) callUno(s, cp.id);
      else autoMove(s, cp.id, rng);
    } catch (e) {
      if (!(e instanceof GameError)) throw e;
    }
    assert.equal(totalCards(s), 168, `card count drifted after step ${steps}`);
    const ids = new Set<number>();
    for (const c of [...s.draw, ...s.discard, ...s.setAside, ...s.players.flatMap((p) => p.hand)]) {
      assert.ok(!ids.has(c.id), 'duplicate card id ' + c.id);
      ids.add(c.id);
    }
    for (const p of s.players) assert.ok(p.hand.length < s.settings.mercyLimit || p.eliminated, 'unchecked 25+ hand');
  }
  assert.ok(s.winner);
  return { steps, knockouts: s.players.filter((p) => p.eliminated).length };
}
let games = 0;
let knockouts = 0;
for (const sz of [2, 3, 4, 5, 6]) {
  for (const sevenZero of [true, false]) {
    for (const stacking of [true, false]) {
      for (let seed = 1; seed <= 40; seed++) {
        const r = simulate(sz, { sevenZero, stacking }, seed * 7919 + sz);
        games++;
        knockouts += r.knockouts;
      }
    }
  }
}
test(`${games} simulated games finished cleanly (${knockouts} knockouts occurred)`, () => assert.ok(games > 0));

console.log(`\n${passed} tests passed`);
