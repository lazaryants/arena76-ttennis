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
  assert.doesNotMatch(html,/DEV ·|paddle-view/);
  assert.match(html,/id="bar-help"/);
  const js=await (await get('/game.js')).text();
  assert.doesNotMatch(js,/paddle-view|stable.paddleView/);
  assert.match((await get('/shared/serve.mjs')).headers.get('content-type'),/javascript/);
  assert.match(html,/id="createPair"/);
  assert.match(html,/id="touchpad"/);
  assert.match(js,/shared\/touchpad\.mjs/);
  assert.match((await get('/shared/touchpad.mjs')).headers.get('content-type'),/javascript/);
  assert.match(html,/id="swing-mode"/);
  assert.doesNotMatch(html,/shift-help|Полоски \+ Shift/);
  assert.doesNotMatch(js,/manualAim|aimOrigin|arena76\.dev/);
  assert.match(js,/faceTilt/);
  assert.match((await get('/shared/swing.mjs')).headers.get('content-type'),/javascript/);
  const ws=new WebSocket('ws://'+host+'/ws',{origin:'https://ttennis.arena76.top'});
  t.after(()=>ws.terminate());
  await once(ws,'open');
  ws.send('create');
  assert.equal(JSON.parse((await once(ws,'message'))[0]).players,1);
  const pair=new WebSocket('ws://'+host+'/ws',{origin:'https://ttennis.arena76.top'});
  t.after(()=>pair.terminate());
  await once(pair,'open');
  pair.send('doubles');
  assert.equal(JSON.parse((await once(pair,'message'))[0]).doubles,true);
  const {match}=JSON.parse((await once(pair,'message'))[0]);
  assert.deepEqual(match.bots,[false,true,true,true]);
});

import {spawnSync} from 'node:child_process';
import {mkdtempSync,symlinkSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

test('stable symlink entry starts the listener even when argv contains the link',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ttennis-launch-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  symlinkSync(fileURLToPath(new URL('../',import.meta.url)),join(dir,'stable'),'dir');
  // The previous release can still own 8011 when tests run. Observe the call without binding.
  const probe=`import {Server} from 'node:net';
    Server.prototype.listen=function(port,host){ console.log(host+':'+port); return this; };`;
  const result=spawnSync(process.execPath,[
    '--import','data:text/javascript,'+encodeURIComponent(probe),
    join(dir,'stable','backend','server.mjs')
  ],{encoding:'utf8',env:{...process.env,TTENNIS_MODE:'stable'},timeout:5000});
  assert.equal(result.status,0,result.stderr);
  assert.equal(result.stdout.trim(),'127.0.0.1:8011');
});
