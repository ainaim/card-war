import { randomInt } from 'node:crypto';

export const MAX_PLAYERS = 5;

export function deal(seats, opener) {
  const deckCount = Math.ceil(seats.length / 2);
  const cards = Array.from({ length: deckCount * 52 }, (_, i) => i % 52);
  for (let i = cards.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  const hands = Array.from({length: MAX_PLAYERS}, () => []);
  const first = seats.indexOf(opener);
  cards.slice(0, 26 * seats.length).forEach((card, i) => hands[seats[(first + i) % seats.length]].push(card));
  return {
    hands, alive: hands.map(hand => hand.length > 0), lastChance: new Set(),
    turn: opener, winner: null, pile: [], buried: [], message: 'The cards are dealt.'
  };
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

function checkWinner(game) {
  if (game.alive.filter(Boolean).length === 1) game.winner = game.alive.indexOf(true);
}

// Skip vacant seats. An empty deck reached after an off-turn penalty can
// recover if the current flip matches, until another player flips or claims.
function passTurn(game, after) {
  checkWinner(game);
  for (let step = 1; step <= game.hands.length && game.winner === null; step++) {
    const next = (after + step) % game.hands.length;
    if (!game.alive[next]) continue;
    if (game.hands[next].length) {
      game.turn = next;
      return;
    }
    if (match(game.pile)) game.lastChance.add(next);
    else {
      game.alive[next] = false;
      checkWinner(game);
    }
  }
}

function closeClaimWindow(game, claimant) {
  for (const i of game.lastChance) {
    if (i !== claimant) game.alive[i] = false;
  }
  game.lastChance.clear();
  checkWinner(game);
}

export function forfeit(game, player) {
  if (game.winner !== null || !game.alive[player]) return;
  game.buried.unshift(...game.hands[player].splice(0));
  game.alive[player] = false;
  game.lastChance.delete(player);
  checkWinner(game);
  if (game.turn === player) passTurn(game, player);
}

export function play(game, player, action, name) {
  if (game.winner !== null || !game.alive[player]) throw Error('You cannot act in this round.');
  const hand = game.hands[player];
  if (action === 'flip') {
    if (player !== game.turn || !hand.length) throw Error('Wait for your turn.');
    closeClaimWindow(game);
    game.pile.push(hand.shift());
    game.message = name + ' flipped a card.';
    if (!hand.length && game.winner === null) {
      if (match(game.pile)) {
        game.lastChance.add(player);
        game.message = name + ' has one last chance to claim.';
      } else {
        game.alive[player] = false;
        game.message = name + ' is out.';
      }
    }
    passTurn(game, player);
    return;
  }
  if (action !== 'claim' || !game.pile.length) throw Error('Flip a card first.');
  const rule = match(game.pile);
  if (rule) {
    const total = game.buried.length + game.pile.length;
    hand.push(...game.buried, ...game.pile);
    game.buried = [];
    game.pile = [];
    closeClaimWindow(game, player);
    game.turn = player;
    game.message = name + ' claimed ' + total + ' with a ' + rule.toLowerCase() + '.';
  } else {
    if (!hand.length) throw Error('Your deck is empty.');
    const paid = hand.splice(0, 2);
    game.buried.unshift(...paid);
    game.message = 'False claim. ' + name + ' paid ' + paid.length + (paid.length === 1 ? ' card.' : ' cards.');
    if (!hand.length && player === game.turn) {
      game.alive[player] = false;
      passTurn(game, player);
    }
  }
}
