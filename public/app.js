const $ = id => document.getElementById(id);
const ranks = ['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
const suits = ['♠','♥','♣','♦'];
const suitNames = ['spades','hearts','clubs','diamonds'];
let seat = JSON.parse(sessionStorage.getItem('cardWarSeat') || 'null');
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
  if (!seat) return;
  const game = state?.game;
  $('waiting').hidden = !!game;
  $('board').hidden = !game;
  $('roomcode').textContent = seat.code;
  const finished = game && game.winner !== null;
  $('roomtitle').textContent = !state ? 'Connecting…' : !game ? 'Waiting for a challenger' :
    finished ? 'Round ' + state.round + ' results' :
    game.turn === seat.player ? 'Your turn to flip' : state.names[game.turn] + '’s turn';
  if (!game) return;
  for (let i = 0; i < 2; i++) {
    const score = $('score' + i);
    score.querySelector('.player-name').textContent = state.names[i] + (i === seat.player ? ' (you)' : '');
    score.querySelector('.card-count').textContent = game.counts[i] + (game.counts[i] === 1 ? ' card' : ' cards');
    score.querySelector('.win-total b').textContent = state.scores[i];
    score.classList.toggle('active', finished ? i === game.winner : i === game.turn);
  }
  $('liveplay').hidden = finished;
  const result = $('result');
  const showingResult = result.hidden && finished;
  result.hidden = !finished;
  if (finished) {
    const won = game.winner === seat.player;
    result.className = won ? 'victory' : 'defeat';
    $('result-title').textContent = won ? 'You won the round!' : 'You lost this round';
    const winner = state.names[game.winner];
    $('result-detail').textContent = won ? 'One more win for ' + winner + '.' : winner + ' takes the point.';
    $('rematch').hidden = state.departed !== null;
    $('rematch').disabled = !online || busy || state.ready[seat.player];
    $('rematch').textContent = state.ready[seat.player] ? 'Ready for rematch' : 'Play again';
    const rival = state.names[1 - seat.player];
    $('rematch-status').textContent = state.departed !== null ? 'Leave the table to start a new game.' :
      state.ready[seat.player] ? 'Waiting for ' + rival + '…' :
      state.ready[1 - seat.player] ? rival + ' wants to play again.' : '';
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
  const locked = !online || busy || game.winner !== null;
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
  sessionStorage.removeItem('cardWarSeat');
  seat = state = stream = null;
  online = busy = false;
  $('joinform').hidden = true;
  $('host').parentElement.hidden = false;
  render();
}
// A fetch stream keeps seat credentials out of URLs and supports tab-specific seats.
async function connect() {
  stream?.abort();
  const controller = new AbortController();
  stream = controller;
  render();
  while (!controller.signal.aborted) {
    try {
      const response = await fetch('/api/' + seat.code + '/events',{
        headers:{Authorization:'Bearer ' + seat.key},signal:controller.signal
      });
      if ([403,404].includes(response.status)) {
        reset(); notice('This room has closed. Host or join another game.'); return;
      }
      if (!response.ok) throw Error('Connection interrupted.');
      const reader = response.body.getReader(), decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const {value,done} = await reader.read();
        if (done) break;
        buffer += decoder.decode(value,{stream:true});
        let boundary;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const packet = buffer.slice(0,boundary);
          buffer = buffer.slice(boundary + 2);
          if (packet.startsWith('data: ')) {
            online = true;
            notice();
            apply(JSON.parse(packet.slice(6)));
          }
        }
      }
    } catch { /* Retry transient connection failures below. */ }
    if (controller.signal.aborted) return;
    online = false; render(); notice('Reconnecting to your table…');
    await new Promise(resolve => setTimeout(resolve,900));
  }
}
async function enter(path) {
  if (busy) return;
  busy = true; notice();
  try {
    const name = $('playername').value.trim();
    seat = await post(path,{name});
    sessionStorage.setItem('cardWarName',name);
    sessionStorage.setItem('cardWarSeat',JSON.stringify(seat));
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
$('leave').onclick = async () => {
  if (busy || (state?.game && state.game.winner === null && !confirm('Leave this game and give your opponent the win?'))) return;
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
  if (e.code !== 'Space' || !state?.game || state.game.winner !== null || e.target.closest('input,textarea,summary') || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); if (!e.repeat) move('claim');
});
if (seat) connect(); else render();
