import test from 'node:test';
import assert from 'node:assert/strict';
import { deal, match, play } from './game.js';

function table(first, second, pile=[]) {
  return {...deal(), hands:[first,second], pile};
}
test('a deal gives each player 26 distinct cards', () => {
  const {hands} = deal();
  assert.deepEqual(hands.map(h=>h.length),[26,26]);
  assert.equal(new Set(hands.flat()).size,52);
});
test('claim patterns use ranks, and only the newest flips', () => {
  assert.equal(match([]),null);
  assert.equal(match([22]),'Ten');
  assert.equal(match([11,24]),'Pair');
  assert.equal(match([0,8]),'Sum of ten');
  assert.equal(match([12,5,25]),'Sandwich');
  assert.equal(match([10,8]),null);
  assert.equal(match([3,16,6]),null);
});
test('penalty stays hidden and is collected with the pile', () => {
  const g = table([4,8,12,13],[15,14],[2]);
  play(g,0,'claim');
  assert.deepEqual(g.buried,[4,8]);
  assert.deepEqual(g.pile,[2]);
  play(g,0,'flip');
  play(g,1,'flip');
  play(g,0,'claim');
  assert.deepEqual(g.hands[0],[13,4,8,2,12,15]);
  assert.deepEqual(g.pile,[]);
  assert.equal(g.turn,0);
});
test('a final flip can lose immediately or give its player one chance to claim', () => {
  const miss = table([4],[3]);
  play(miss,0,'flip');
  assert.equal(miss.winner,1);
  for (const action of ['recover','opponent claim','next flip']) {
    const g = table([9],[2,3]);
    play(g,0,'flip'); assert.equal(g.winner,null);
    if (action === 'recover') {
      play(g,0,'claim');
      assert.deepEqual(g.hands[0],[9]); assert.equal(g.winner,null);
    } else {
      play(g,1,action === 'opponent claim' ? 'claim' : 'flip');
      assert.equal(g.winner,1);
    }
  }
});
test('an off-turn false claim with one card pays the last card', () => {
  const g = table([2,3],[4],[8]);
  play(g,1,'claim');
  assert.deepEqual(g.buried,[4]);
  assert.equal(g.winner,null);
  play(g,0,'flip');
  assert.equal(g.winner,0);
});
