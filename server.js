import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { deal, forfeit, MAX_PLAYERS, play } from './game.js';
import { discordPlayer } from './discord.js';

const rooms = new Map();
const instances = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const assets = new Map(Object.entries({
  '/':['index.html','text/html'], '/app.js':['app.js','text/javascript'],
  '/activity.bundle.js':['activity.bundle.js','text/javascript'], '/style.css':['style.css','text/css']
}));
function json(res, status, data) {
  res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
}
async function body(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 2048) throw Error('Request too large.');
  }
  return JSON.parse(text || '{}');
}
function nameFrom(data) {
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) throw Error('Enter a name between 1 and 24 characters.');
  return name;
}
function createRoom(instance = null) {
  let code;
  do { code = Array.from({length:5}, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
  const room = {code, instance, seats:[], host:0, round:0, rev:0, game:null, listeners:new Set()};
  rooms.set(code, room);
  if (instance) instances.set(instance, room);
  return room;
}
function occupied(room) {
  return room.seats.flatMap((seat, i) => seat.key ? [i] : []);
}
function takeSeat(room, name, id = null) {
  const existing = id ? room.seats.findIndex(s => s.key && s.id === id) : -1;
  if (existing >= 0) {
    const seat = room.seats[existing];
    seat.seen = Date.now();
    return {code:room.code, key:seat.key, player:existing};
  }
  if (room.game) throw Error('This round has started. Join a new table or wait for the next lobby.');
  let player = room.seats.findIndex(s => !s.key);
  if (player < 0) player = room.seats.length;
  if (player >= MAX_PLAYERS) throw Error('All five seats are taken.');
  const key = randomBytes(24).toString('hex');
  room.seats[player] = {name, id, key, wins:0, ready:false, seen:Date.now()};
  publish(room);
  return {code:room.code, key, player};
}
function snapshot(room) {
  const g = room.game;
  return {code:room.code, rev:room.rev, host:room.host, round:room.round,
    players:room.seats.map(s => ({name:s.name, wins:s.wins, ready:s.ready, present:!!s.key})),
    game:g && {counts:g.hands.map(h => h.length), cards:g.pile.slice(-3), size:g.buried.length + g.pile.length,
      alive:g.alive, turn:g.turn, winner:g.winner, message:g.message}
  };
}
function publish(room) {
  room.rev++;
  for (const callback of room.listeners) callback();
}
function startRound(room) {
  const members = occupied(room);
  if (members.length < 2) throw Error('At least two players are needed.');
  room.game = deal(members, members[room.round % members.length]);
  room.round++;
  for (const seat of room.seats) seat.ready = false;
}
function checkReady(room) {
  const members = occupied(room);
  if (!members.length || !members.every(i => room.seats[i].ready)) return;
  if (members.length > 1) startRound(room);
  else room.game = null;
}
function leave(room, i) {
  const member = room.seats[i];
  member.key = null;
  member.ready = false;
  const members = occupied(room);
  if (room.host === i) room.host = members[0];
  if (!members.length) {
    rooms.delete(room.code);
    if (room.instance) instances.delete(room.instance);
  } else if (room.game && room.game.winner === null) {
    forfeit(room.game, i);
    room.game.message = member.name + ' left the table.';
    if (room.game.winner !== null) room.seats[room.game.winner].wins++;
  } else if (room.game) checkReady(room);
  publish(room);
}

// A held HTTP request returns as soon as the table changes, including through Discord's proxy.
function watch(room, member, res, since) {
  const reply = () => {
    cleanup();
    if (member.key) json(res, 200, snapshot(room));
    else json(res, 403, {error:'Your seat has closed.'});
  };
  const timeout = setTimeout(reply, 16000);
  function cleanup() {
    clearTimeout(timeout);
    room.listeners.delete(reply);
    res.off('close', cleanup);
  }
  if (since !== String(room.rev)) return reply();
  room.listeners.add(reply);
  res.once('close', cleanup);
}

const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const asset = assets.get(url.pathname);
    if (asset && req.method === 'GET') {
      const file = await readFile(new URL('./public/' + asset[0], import.meta.url));
      return res.writeHead(200,{'Content-Type':asset[1] + '; charset=utf-8'}).end(file);
    }
    if (req.method === 'GET' && url.pathname === '/api/config') {
      return json(res,200,{clientId:process.env.DISCORD_CLIENT_ID || ''});
    }
    if (req.method === 'POST' && url.pathname === '/api/activity') {
      const {code, instance} = await body(req);
      if (typeof instance !== 'string' || !/^[\w-]{1,128}$/.test(instance)) throw Error('Invalid Discord Activity instance.');
      const user = await discordPlayer(code);
      const room = instances.get(instance) || createRoom(instance);
      return json(res,200,{seat:takeSeat(room,user.name,user.id), access_token:user.access_token});
    }
    if (req.method === 'POST' && url.pathname === '/api/host') {
      const name = nameFrom(await body(req));
      return json(res,201,takeSeat(createRoom(),name));
    }

    const parts = /^\/api\/([A-Z2-9]{5})\/(join|state|start|move|leave|rematch)$/.exec(url.pathname);
    if (!parts) return json(res,404,{error:'Unknown action.'});
    const [,code,route] = parts;
    const data = req.method === 'POST' ? await body(req) : {};
    const room = rooms.get(code);
    if (!room) return json(res,404,{error:'Room not found.'});
    if (req.method === 'POST' && route === 'join') {
      if (room.instance) throw Error('Join this table inside Discord.');
      return json(res,200,takeSeat(room,nameFrom(data)));
    }
    const key = req.headers.authorization?.replace(/^Bearer /,'');
    const player = room.seats.findIndex(s => s.key && s.key === key);
    if (player < 0) return json(res,403,{error:'This device has no seat here.'});
    const member = room.seats[player];
    member.seen = Date.now();
    if (req.method === 'GET' && route === 'state') return watch(room, member, res, url.searchParams.get('since'));
    if (req.method !== 'POST') return json(res,405,{error:'Unsupported method.'});
    if (route === 'leave') {
      leave(room,player);
      return json(res,200,{});
    }
    if (route === 'start') {
      if (room.host !== player || room.game) throw Error('Only the host can start from the lobby.');
      startRound(room);
    } else if (route === 'rematch') {
      if (!room.game || room.game.winner === null || room.round !== data.round) throw Error('This round is no longer open for a rematch.');
      if (member.ready) return json(res,200,snapshot(room));
      member.ready = true;
      checkReady(room);
    } else if (route === 'move') {
      if (!room.game) throw Error('Waiting for the deal.');
      if (data.rev !== room.rev) return json(res,409,{error:'The table changed before your move arrived.',state:snapshot(room)});
      play(room.game,player,data.action,member.name);
      if (room.game.winner !== null) room.seats[room.game.winner].wins++;
    } else return json(res,404,{error:'Unknown action.'});
    publish(room);
    return json(res,200,snapshot(room));
  } catch (error) {
    json(res,400,{error:error.message});
  }
});

setInterval(() => {
  for (const room of rooms.values()) {
    for (const i of occupied(room)) {
      if (Date.now() - room.seats[i].seen > 120000) leave(room,i);
    }
  }
},15000).unref();
server.listen(Number(process.env.PORT || 3000),'0.0.0.0',() => console.log('Card War listening on port ' + server.address().port));
