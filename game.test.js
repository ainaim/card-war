import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, match, play, forfeit } from './game.js';

function table(hands, pile = []) {
  return {hands, pile, alive:hands.map(() => true), buried:[], lastChance:new Set(), turn:0, winner:null};
}

for (let count = 2; count <= 5; count++) {
  test(count + ' players receive 26 cards each from the correct number of decks', () => {
    const seats = Array.from({length:count}, (_, i) => i);
    const {hands} = deal(seats, 1);
    assert.deepEqual(hands.slice(0,count).map(h => h.length),seats.map(() => 26));
    assert.equal(hands.flat().length,26*count);
    const frequency = Array(52).fill(0);
    for (const card of hands.flat()) frequency[card]++;
    for (const copies of frequency) {
      assert.ok(copies <= Math.ceil(count/2));
      if (count % 2 === 0) assert.equal(copies,count/2);
    }
  });
}
test('all four patterns use only recent flips', () => {
  assert.equal(match([22]),'Ten');
  assert.equal(match([11,24]),'Pair');
  assert.equal(match([0,8]),'Sum of ten');
  assert.equal(match([12,5,25]),'Sandwich');
  assert.equal(match([3,16,6]),null);
});
test('any of five players can claim even when another player flipped', () => {
  for (let i=0;i<5;i++) {
    const g = table([[9,1],[2],[3],[4],[5]]);
    play(g,0,'flip','Host');
    play(g,i,'claim','Claimant');
    assert.equal(g.turn,i);
    assert.equal(g.hands[i].at(-1),9);
    assert.deepEqual(g.pile,[]);
  }
});
test('two hidden penalty cards go to a later claimant', () => {
  const g = table([[4,8,12,13],[15,14],[23]],[2]);
  play(g,0,'claim','A');
  assert.deepEqual(g.buried,[4,8]);
  assert.deepEqual(g.pile,[2]);
  play(g,0,'flip','A'); play(g,1,'flip','B'); play(g,2,'claim','C');
  assert.deepEqual(g.hands[2],[23,4,8,2,12,15]);
});
test('a missed final flip eliminates only its player and skips their seat', () => {
  const g = table([[3],[2],[7,5]]);
  play(g,0,'flip','A');
  assert.equal(g.winner,null); assert.equal(g.turn,1);
  assert.throws(()=>play(g,0,'claim','A'));
  play(g,1,'flip','B'); assert.equal(g.winner,2);
});
test('final matching flip may be recovered or expires on the next flip or claim', () => {
  for (const action of ['recover','flip','claim']) {
    const g = table([[9],[1,2],[3]]);
    play(g,0,'flip','A');
    if (action==='recover') {
      play(g,0,'claim','A'); assert.deepEqual(g.hands[0],[9]); assert.equal(g.turn,0);
    } else {
      play(g,1,action,'B'); assert.equal(g.alive[0],false); assert.equal(g.winner,null);
    }
  }
});
test('an off-turn player who pays their last card can still claim the next match', () => {
  const g = table([[9,1],[2],[3]],[4]);
  play(g,1,'claim','B'); assert.deepEqual(g.buried,[2]);
  play(g,0,'flip','A'); assert.equal(g.turn,2);
  play(g,1,'claim','B'); assert.equal(g.turn,1); assert.equal(g.hands[1].length,3);
});
test('leaving moves hidden cards under the pile and play continues in seat order', () => {
  const g = table([[1,2],[3],[9],[2]]);
  forfeit(g,0); assert.equal(g.turn,1); assert.deepEqual(g.buried,[1,2]);
  forfeit(g,2); assert.equal(g.turn,1); assert.equal(g.winner,null);
  forfeit(g,3); assert.equal(g.winner,1);
});
