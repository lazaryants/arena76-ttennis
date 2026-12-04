import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {WebSocket} from 'ws';
import {createGameServer} from '../backend/server.mjs';

test('stable root, modules and WebSocket are independent from dev',async t=>{
  const server=createGameServer(undefined,true);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const host='127.0.0.1:'+server.address().port;
  t.after(()=>server.close());
  const get=path=>fetch('http://'+host+path);
  assert.deepEqual(await (await get('/health')).json(),{ok:true,mode:'stable'});
  assert.equal((await get('/dev/health')).status,404);
  const html=await (await get('/')).text();
  assert.match(html,/Сетевая игра/);
  assert.doesNotMatch(html,/DEV ·/);
  assert.match((await get('/shared/serve.mjs')).headers.get('content-type'),/javascript/);
  const ws=new WebSocket('ws://'+host+'/ws',{origin:'https://ttennis.arena76.top'});
  t.after(()=>ws.terminate());
  await once(ws,'open');
  ws.send('create');
  assert.equal(JSON.parse((await once(ws,'message'))[0]).players,1);
});
