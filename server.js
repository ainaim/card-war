import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { deal, play } from './game.js';

const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const token = () => randomBytes(24).toString('hex');
const assets = new Map(Object.entries({
  '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/style.css': ['style.css', 'text/css']
}));
const json = (res, status, body) => {
  res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
};
function snapshot(r) {
  const g = r.game;
  return {code:r.code, rev:r.rev, seated:r.keys.length,
    names:r.names, scores:r.scores, round:r.round, ready:r.ready, departed:r.departed, game:g && {
    counts:g.hands.map(h => h.length), cards:g.pile.slice(-3), size:g.pile.length + g.buried.length,
    turn:g.turn, winner:g.winner, message:g.message
  }};
}
function publish(r) {
  r.rev++;
  r.touched = Date.now();
  const msg = 'data: ' + JSON.stringify(snapshot(r)) + '\n\n';
  for (const stream of r.streams) stream.write(msg);
}
async function body(req) {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (data.length > 2048) throw Error('Request too large.');
  }
  return JSON.parse(data || '{}');
}
function playerName(data) {
  const name = typeof data?.name === 'string' ? data.name.trim() : '';
  if (!name || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw Error('Enter a name between 1 and 24 characters.');
  }
  return name;
}

function startRound(room) {
  const opener = room.round % 2;
  room.round++;
  room.ready = [false, false];
  room.game = deal(opener, room.names[opener]);
}

const server = http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://localhost');
    const asset = assets.get(url.pathname);
    if (asset && req.method === 'GET') {
      const file = await readFile(new URL('./public/' + asset[0],import.meta.url));
      res.writeHead(200,{'Content-Type':asset[1] + '; charset=utf-8'}).end(file);
      return;
    }
    if (url.pathname === '/api/host' && req.method === 'POST') {
      const name = playerName(await body(req));
      let code;
      do {code = Array.from({length:5}, () => alphabet[randomInt(alphabet.length)]).join('');} while (rooms.has(code));
      const r = {code, keys:[token()], names:[name], scores:[0,0], round:0, ready:[false,false], departed:null, game:null, rev:0, streams:new Set(), touched:Date.now()};
      rooms.set(code,r);
      return json(res,201,{code,key:r.keys[0],player:0});
    }
    const parts = /^\/api\/([A-Z2-9]{5})\/(join|events|move|leave|rematch)$/.exec(url.pathname);
    const room = parts && rooms.get(parts[1]);
    if (!room) return json(res,404,{error:'Room not found. Check the five-character code.'});
    const route = parts[2];
    if (route === 'join' && req.method === 'POST') {
      const name = playerName(await body(req));
      if (!rooms.has(room.code)) throw Error('This room has closed.');
      if (room.keys.length === 2) throw Error('Both seats are taken.');
      room.keys.push(token());
      room.names.push(name);
      startRound(room);
      publish(room);
      return json(res,200,{code:room.code,key:room.keys[1],player:1});
    }
    const player = room.keys.indexOf(req.headers.authorization?.replace(/^Bearer /,''));
    if (player < 0) return json(res,403,{error:'This device has no seat in the room.'});
    if (route === 'leave' && req.method === 'POST') {
      if (!room.game) rooms.delete(room.code);
      else if (room.departed === null) {
        room.departed = player;
        if (room.game.winner === null) {
          room.game.winner = 1 - player;
          room.scores[room.game.winner]++;
        }
        room.game.message = room.names[player] + ' left the table.';
        publish(room);
      }
      return json(res,200,{});
    }
    if (route === 'events' && req.method === 'GET') {
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store','X-Accel-Buffering':'no'});
      res.write('data: ' + JSON.stringify(snapshot(room)) + '\n\n');
      room.streams.add(res);
      const beat = setInterval(() => res.write(': keepalive\n\n'),15000);
      res.on('close',() => { clearInterval(beat); room.streams.delete(res); room.touched = Date.now(); });
      return;
    }
    if (route === 'rematch' && req.method === 'POST') {
      const data = await body(req);
      if (!room.game || room.game.winner === null || room.round !== data.round || room.departed !== null) {
        throw Error('This round is no longer open for a rematch.');
      }
      if (!room.ready[player]) {
        room.ready[player] = true;
        if (room.ready.every(Boolean)) startRound(room);
        publish(room);
      }
      return json(res,200,snapshot(room));
    }
    if (route === 'move' && req.method === 'POST') {
      const data = await body(req);
      if (!room.game) throw Error('Waiting for player 2.');
      if (data.rev !== room.rev) return json(res,409,{error:'The table changed before your move arrived.',state:snapshot(room)});
      play(room.game,player,data.action,room.names[player]);
      if (room.game.winner !== null) room.scores[room.game.winner]++;
      publish(room);
      return json(res,200,snapshot(room));
    }
    json(res,404,{error:'Unknown action.'});
  } catch (error) {json(res,400,{error:error.message});}
});
setInterval(() => {
  for (const [code,r] of rooms) {
    if (!r.streams.size && Date.now() - r.touched > 3600000) rooms.delete(code);
  }
},60000).unref();
server.listen(Number(process.env.PORT || 3000),'0.0.0.0',() => {
  const port = server.address().port;
  console.log('Card War: http://localhost:' + port);
  for (const net of Object.values(networkInterfaces()).flat()) {
    if (net.family === 'IPv4' && !net.internal) console.log('Network: http://' + net.address + ':' + port);
  }
});
