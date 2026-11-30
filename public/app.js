const $ = id => document.getElementById(id);
const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const suits = ['♠','♥','♣','♦'];
const suitNames = ['spades','hearts','clubs','diamonds'];
const embedded = new URLSearchParams(location.search).has('frame_id');
const seatKey = 'cardWarMultiplayerSeat';
let seat = embedded ? null : JSON.parse(sessionStorage.getItem(seatKey) || 'null');
let state = null, stream = null, online = false, busy = false;
$('pips').innerHTML = '<span>♥</span>'.repeat(10);
function notice(message = '') { $('notice').textContent = message; }
function cardFace(card) {
  const suit = Math.floor(card / 13), rank = ranks[card % 13];
  const el = document.createElement('div');
  el.className = 'playingcard' + (suit % 2 ? ' red' : '');
  el.setAttribute('role','img');
  el.setAttribute('aria-label',rank + ' of ' + suitNames[suit]);
  const corner = '<span class="corner">' + rank + '<small>' + suits[suit] + '</small></span>';
  el.innerHTML = corner + '<span class="bigpip">' + suits[suit] + '</span>' + corner.replace('corner','corner foot');
  return el;
}
function render() {
  $('lobby').hidden = !!seat;
  $('room').hidden = !seat;
  $('table-label').textContent = seat ? 'Table ' + seat.code + (state?.round ? ' · Round ' + state.round : '') : 'Open table';
  $('discord-join').hidden = !embedded;
  $('discord-join').disabled = busy;
  if (embedded) $('host').parentElement.hidden = true;
  if (!seat) return;
  const game = state?.game;
  $('waiting').hidden = !!game;
  $('board').hidden = !game;
  $('roomcode').textContent = seat.code;
  const finished = game && game.winner !== null;
  const players = state?.players || [];
  const present = players.filter(p => p.present);
  $('roomtitle').textContent = !state ? 'Connecting…' : !game ? 'Table lobby' :
    finished ? 'Round ' + state.round + ' results' : !game.alive[seat.player] ? 'You’re out · Watching' :
    game.turn === seat.player ? 'Your turn to flip' : players[game.turn].name + '’s turn';
  if (!game) {
    $('browser-invite').hidden = embedded;
    $('invite').textContent = embedded ? 'Join this Activity together in Discord.' : 'Invite friends with this room code.';
    $('roster').textContent = present.length + ' / 5 seated · ' + present.map(p => p.name).join(', ');
    $('start').hidden = seat.player !== state?.host;
    $('start').disabled = !online || busy || present.length < 2;
    return;
  }
  const scoreboard = $('scores');
  scoreboard.replaceChildren(...players.flatMap((p,i) => {
    if (!p.present && !game.alive[i] && !p.wins) return [];
    const score = $('score-template').content.firstElementChild.cloneNode(true);
    score.querySelector('.player-name').textContent = p.name + (i === seat.player ? ' (you)' : '');
    score.querySelector('.card-count').textContent = !p.present ? 'Left table' : !game.alive[i] ? 'Eliminated' :
      game.counts[i] + (game.counts[i] === 1 ? ' card' : ' cards');
    score.querySelector('.win-total b').textContent = p.wins;
    score.classList.toggle('active', finished ? i === game.winner : i === game.turn);
    return [score];
  }));
  $('liveplay').hidden = finished;
  const result = $('result');
  const showingResult = result.hidden && finished;
  result.hidden = !finished;
  if (finished) {
    const won = game.winner === seat.player;
    result.className = won ? 'victory' : 'defeat';
    $('result-title').textContent = won ? 'You won the round!' : 'You lost this round';
    const winner = players[game.winner].name;
    $('result-detail').textContent = won ? 'One more win for ' + winner + '.' : winner + ' takes the point.';
    const ready = present.filter(p => p.ready).length;
    $('rematch').disabled = !online || busy || players[seat.player].ready;
    $('rematch').textContent = present.length === 1 ? 'Open lobby' : players[seat.player].ready ? 'Ready for rematch' : 'Play again';
    $('rematch-status').textContent = present.length === 1 ? 'Open the lobby to invite more players.' : ready + ' / ' + present.length + ' ready for the next round.';
    if (showingResult) $('result-title').focus({preventScroll:true});
  }
  const fingerprint = game.cards.join(',');
  if ($('played').dataset.cards !== fingerprint || !$('played').firstChild) {
    $('played').dataset.cards = fingerprint;
    $('played').replaceChildren(...game.cards.map(cardFace));
    if (!game.cards.length) $('played').innerHTML = '<div class="emptycard" aria-label="Empty pile">♠</div>';
  }
  $('pilecount').textContent = 'Pile · ' + game.size + (game.size === 1 ? ' card' : ' cards');
  $('message').textContent = game.message;
  const locked = !online || busy || game.winner !== null || !game.alive[seat.player];
  $('flip').disabled = locked || game.turn !== seat.player || !game.counts[seat.player];
  $('claim').disabled = locked || !game.cards.length;
}
function apply(next) {
  if (!state || next.rev >= state.rev) state = next;
  render();
}
async function post(path,data) {
  const response = await fetch('/api/' + path,{method:'POST',headers:{
    'Content-Type':'application/json',...(seat && {Authorization:'Bearer ' + seat.key})
  },body:JSON.stringify(data || {})});
  const result = await response.json();
  if (!response.ok) {
    if (result.state) apply(result.state);
    throw Error(result.error || 'Could not reach the table.');
  }
  return result;
}
function reset() {
  stream?.abort();
  if (!embedded) sessionStorage.removeItem(seatKey);
  $('confirm-leave').hidden = true;
  seat = state = stream = null;
  online = busy = false;
  $('joinform').hidden = true;
  $('host').parentElement.hidden = false;
  render();
}
async function connect() {
  stream?.abort();
  const controller = new AbortController();
  stream = controller;
  render();
  while (!controller.signal.aborted) {
    try {
      const suffix = state ? '?since=' + state.rev : '';
      const response = await fetch('/api/' + seat.code + '/state' + suffix, {
        headers:{Authorization:'Bearer ' + seat.key},signal:controller.signal,cache:'no-store'
      });
      if (controller.signal.aborted) return;
      if ([403,404].includes(response.status)) {
        reset(); notice('Your seat has closed. Join a new table.'); return;
      }
      if (!response.ok) throw Error('Connection interrupted.');
      const next = await response.json();
      if (controller.signal.aborted) return;
      if (!online) notice();
      online = true;
      if (!state || state.rev !== next.rev) apply(next);
      else render();
    } catch {
      if (controller.signal.aborted) return;
      online = false; render(); notice('Reconnecting to your table…');
      await new Promise(resolve => setTimeout(resolve,900));
    }
  }
}

async function openDiscord() {
  if (busy) return;
  busy = true; render(); notice('Joining your Discord table…');
  try {
    const {joinActivity} = await import('./activity.bundle.js');
    seat = await joinActivity();
    connect();
  } catch (error) { notice(error.message); }
  finally { busy = false; render(); }
}
$('discord-join').onclick = openDiscord;
async function enter(path) {
  if (busy) return;
  busy = true; notice();
  try {
    const name = $('playername').value.trim();
    seat = await post(path,{name});
    sessionStorage.setItem('cardWarName',name);
    sessionStorage.setItem(seatKey,JSON.stringify(seat));
    connect();
  } catch (e) { notice(e.message); }
  finally {busy = false; render();}
}
function showEntry(joining) {
  $('host').parentElement.hidden = true;
  $('joinform').hidden = false;
  $('codefield').hidden = !joining;
  $('code').disabled = !joining;
  $('code').required = joining;
  $('enter').textContent = joining ? 'Join game' : 'Host game';
  $('playername').value = sessionStorage.getItem('cardWarName') || $('playername').value;
  notice();
  $('playername').focus();
}
$('host').onclick = () => showEntry(false);
$('openjoin').onclick = () => showEntry(true);
$('cancel').onclick = () => {
  const previous = $('code').disabled ? 'host' : 'openjoin';
  if (busy) return;
  reset(); notice(); $(previous).focus();
};
$('joinform').onsubmit = e => {
  e.preventDefault();
  if (!$('playername').value.trim()) {
    notice('Enter your name to take a seat.');
    $('playername').focus();
    return;
  }
  enter($('code').disabled ? 'host' : $('code').value.trim().toUpperCase() + '/join');
};
$('rematch').onclick = async () => {
  if ($('rematch').disabled) return;
  busy = true; render(); notice();
  try {apply(await post(seat.code + '/rematch',{round:state.round}));}
  catch (e) {notice(e.message);}
  finally {busy = false; render();}
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(seat.code); notice('Room code copied.'); }
  catch {
    const range = document.createRange(); range.selectNodeContents($('roomcode'));
    const selection = getSelection(); selection.removeAllRanges(); selection.addRange(range);
    notice('Room code selected. Copy it or read it to your opponent.');
  }
};
$('start').onclick = async () => {
  if ($('start').disabled) return;
  busy = true; render(); notice();
  try {apply(await post(seat.code + '/start'));}
  catch(e) {notice(e.message);}
  finally {busy = false; render();}
};
$('leave').onclick = () => { $('confirm-leave').hidden = false; $('stay').focus(); };
$('stay').onclick = () => { $('confirm-leave').hidden = true; $('leave').focus(); };
$('exit').onclick = async () => {
  if (busy) return;
  busy = true;
  try {await post(seat.code + '/leave'); reset(); notice();}
  catch(e) {notice(e.message);}
  finally {busy = false; render();}
};
async function move(action) {
  if ($(action).disabled) return;
  busy = true; render(); notice();
  try {apply(await post(seat.code + '/move',{action,rev:state.rev}));}
  catch(e) {notice(e.message);}
  finally {busy = false; render();}
}
$('flip').onclick = () => move('flip');
$('claim').onclick = () => move('claim');
window.addEventListener('keydown',e => {
  if (e.code !== 'Space' || !state?.game || state.game.winner !== null || !$('confirm-leave').hidden || e.target.closest('input,textarea,summary') || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); if (!e.repeat) move('claim');
});
if (embedded) openDiscord(); else if (seat) connect(); else render();
