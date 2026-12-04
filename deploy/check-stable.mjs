import {WebSocket} from 'ws';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const timer=setTimeout(()=>process.exit(1),8000);
const host='ttennis.arena76.top';
const open=async()=>{
  const ws=new WebSocket('wss://'+host+'/ws',{
    origin:'https://'+host, family:4,
    lookup:(_host,_opts,cb)=>cb(null,'127.0.0.1',4)
  });
  await once(ws,'open');
  return ws;
};
const a=await open(), b=await open();
const next=async ws=>JSON.parse((await once(ws,'message'))[0]);
a.send('create');
const {id}=await next(a);
const joined=Promise.all([next(a),next(b)]);
b.send(id);
for(const msg of await joined) assert.equal(msg.players,2);
a.terminate();
b.terminate();
clearTimeout(timer);
console.log('OK: two players connected via WSS');
