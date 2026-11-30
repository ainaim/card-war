import { randomInt } from 'node:crypto';

export function deal(opener = 0, name = 'Player ' + (opener + 1)) {
  const cards = Array.from({ length: 52 }, (_, i) => i);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return { hands: [cards.slice(0, 26), cards.slice(26)], pile: [], buried: [],
    turn: opener, winner: null, finalChance: null, message: name + ' opens the pile.' };
}

const rank = card => card % 13 + 1;

export function match(pile) {
  const [a, b, c] = pile.slice(-3).reverse().map(rank);
  if (a === 10) return 'Ten';
  if (a && a === b) return 'Pair';
  if (a + b === 10) return 'Sum of ten';
  if (a && a === c) return 'Sandwich';
  return null;
}

export function play(game, player, action, name = 'Player ' + (player + 1)) {
  const other = 1 - player;
  const hand = game.hands[player];
  if (game.winner !== null) throw Error('This game is over.');
  if (action === 'flip') {
    if (player !== game.turn) throw Error('Wait for your turn.');
    if (!hand.length) throw Error('Your deck is empty.');
    const previousChance = game.finalChance;
    game.pile.push(hand.shift());
    const matched = match(game.pile);
    game.turn = other;
    game.message = name + ' flipped a card.';
    if (previousChance !== null) game.winner = 1 - previousChance;
    else if (!hand.length && !matched) game.winner = other;
    else if (!hand.length) {
      game.finalChance = player;
      game.message = 'Last card matched! Claim before the next flip.';
    }
    // A penalty can empty the next player's deck. They may recover on this flip.
    if (!game.hands[other].length && game.winner === null && hand.length) {
      if (matched) {
        game.turn = player;
        game.finalChance = other;
        game.message = 'Last chance to claim before the next flip.';
      } else game.winner = player;
    }
    return;
  }
  if (action !== 'claim' || !game.pile.length) throw Error('Flip a card first.');
  const rule = match(game.pile);
  if (rule) {
    const total = game.buried.length + game.pile.length;
    hand.push(...game.buried, ...game.pile);
    game.buried = [];
    game.pile = [];
    game.finalChance = null;
    game.turn = player;
    game.message = name + ' claimed ' + total + ' with a ' + rule.toLowerCase() + '.';
    if (!game.hands[other].length) game.winner = player;
  } else {
    if (!hand.length) throw Error('Your deck is empty.');
    const paid = hand.splice(0, 2);
    game.buried.unshift(...paid);
    game.message = 'False claim. ' + name + ' paid ' + paid.length + (paid.length === 1 ? ' card.' : ' cards.');
    if (!hand.length && player === game.turn) game.winner = other;
  }
}
