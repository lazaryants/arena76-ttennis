import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createGameServer } from '../backend/server.mjs';

test('dev files and two-player room lifecycle', async t => {
  const server = createGameServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const host = '127.0.0.1:' + server.address().port;
  const clients = [];
  t.after(() => { for (const c of clients) c.terminate(); server.close(); });
  const get = path => fetch('http://' + host + path);
  assert.match(await (await get('/dev/')).text(),/roomAction/);
  for (const name of ['game.js?v=16','style.css?v=12','lobby.js','shared/touchpad.mjs','shared/swing.mjs','shared/court.mjs','shared/serve.mjs','health'])
    assert.equal((await get('/dev/'+name)).status,200);
  for (const url of ['/','/dev/.git/config','/dev/backend/server.mjs'])
    assert.equal((await get(url)).status,404);
  async function connect() {
    const c = new WebSocket('ws://'+host+'/dev/ws',{origin:'https://ttennis.arena76.top'});
    clients.push(c);
    await once(c,'open');
    return c;
  }
  const next = async c => {
    for (;;) {
      const data = JSON.parse((await once(c,'message'))[0].toString());
      if (!data.match) return data;
    }
  };
  const [a,b,c] = await Promise.all([connect(),connect(),connect()]);
  a.send('ping');
  assert.equal((await next(a)).pong,true);
  a.send('create');
  const {id,players} = await next(a);
  assert.equal(players,1);
  const joined = Promise.all([next(a),next(b)]);
  b.send(id);
  for (const msg of await joined) assert.deepEqual(msg,{id,players:2});
  c.send(id);
  assert.equal((await next(c)).error,'full');
  b.close();
  assert.equal((await next(a)).players,1);
  c.send(id);
  assert.equal((await next(c)).players,2);
});
