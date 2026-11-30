import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

test('five-seat lobby, claim races, elimination and rematch through HTTP', async t => {
  const proc = spawn(process.execPath, ['server.js'], {env:{...process.env,PORT:'0'}});
  t.after(() => proc.kill());
  const [line] = await once(proc.stdout, 'data');
  const port = line.toString().match(/port (\d+)/)[1];
  const base = 'http://127.0.0.1:' + port + '/api/';
  async function post(path, data = {}, seat) {
    const res = await fetch(base + path, {
      method:'POST', headers:{'Content-Type':'application/json', ...(seat && {Authorization:'Bearer ' + seat.key})},
      body:JSON.stringify(data)
    });
    return {status:res.status, data:await res.json()};
  }
  const host = (await post('host',{name:'One'})).data;
  const path = host.code + '/';
  const players = [host];
  assert.equal((await post(path+'start',{},host)).status,400);
  for (const name of ['Two','Three','Four','Five']) players.push((await post(path+'join',{name})).data);
  assert.equal((await post(path+'join',{name:'Six'})).status,400);
  assert.equal((await post(path+'start',{},players[4])).status,400);
  let state = (await post(path+'start',{},host)).data;
  assert.deepEqual(state.game.counts,[26,26,26,26,26]);
  // Wait for an actual match and then submit two claims against the same flip.
  const {match} = await import('./game.js');
  for (let i=0; !match(state.game.cards); i++) {
    assert.ok(i < 130);
    state = (await post(path+'move',{rev:state.rev,action:'flip'},players[state.game.turn])).data;
  }
  const actions = await Promise.all([3,4].map(i => post(path+'move',{rev:state.rev,action:'claim'},players[i])));
  assert.deepEqual(actions.map(r=>r.status).sort(),[200,409]);
  state = actions.find(r=>r.status===200).data;
  assert.equal(state.game.size,0);
  for (let i=0; i<135 && state.game.winner===null; i++) {
    state = (await post(path+'move',{rev:state.rev,action:'flip'},players[state.game.turn])).data;
  }
  const winner = state.game.winner;
  assert.notEqual(winner,null);
  assert.equal(state.players[winner].wins,1);
  assert.equal(state.game.alive.filter(Boolean).length,1);
  const votes = await Promise.all(players.map(p=>post(path+'rematch',{round:1},p)));
  const next = votes.find(v=>v.data.round===2).data;
  assert.deepEqual(next.game.counts,[26,26,26,26,26]);
  assert.equal(next.players[winner].wins,1);
  assert.equal(next.game.turn,1);
  assert.equal((await post(path+'rematch',{round:1},host)).status,400);
});
