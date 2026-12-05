import test from 'node:test';
import assert from 'node:assert/strict';
import {newMatch,step,input,nextSeat,changeSeat} from '../backend/match.mjs';
import {createGameServer} from '../backend/server.mjs';
import {once} from 'node:events';
import {WebSocket} from 'ws';

function begin(m) {
  m.bots.forEach((bot,i)=>{if (!bot) input(m,i,{type:'ready'});});
  assert.equal(m.phase,'live');
}
function until(m,done) {
  for(let i=0;i<3600 && !done();i++) step(m,1/120);
  assert.ok(done());
}
const humans = () => newMatch(true,[false,false,false,false]);

test('one to four human seats, robots are always ready and never take client input',()=>{
  for (let n=1;n<=4;n++) {
    const m=newMatch(true,[0,1,2,3].map(i=>i>=n));
    if (n<4) {
      const x=m.paddles[3].x;
      input(m,3,{type:'move',x:1,y:1,side:0,vertical:0});
      assert.equal(m.paddles[3].x,x);
    }
    for(let i=0;i<n-1;i++) input(m,i,{type:'ready'});
    assert.equal(m.phase,'ready');
    input(m,n-1,{type:'ready'});
    assert.equal(m.phase,'live');
  }
});

test('four legal hitters in order, even if the wrong partner covers the ball',()=>{
  const m=humans();
  begin(m);
  for (const h of [0,1,2,3]) {
    const r=nextSeat(m,h);
    const y=r%2?-1:1;
    m.ball={x:0,y,z:.15,hitter:h,bounced:true,spin:{side:0,vertical:0}};
    const move={type:'move',x:0,y:1,side:0,vertical:0};
    input(m,r^2,move);
    assert.equal(m.ball.hitter,h);
    input(m,r,move);
    assert.equal(m.ball.hitter,r);
  }
  assert.deepEqual(m.events.map(e=>e.i),[1,2,3,0]);
});

test('diagonal service from left, centre and right for every server and either edge',()=>{
  for (let h=0;h<4;h++) for (const start of [-.7,0,.7]) for (const x of [-1,1]) {
    const m=humans();
    m.server=h; m.receiver=(h+1)%4;
    input(m,h,{type:'move',x:start,y:1.45,side:0,vertical:0});
    begin(m);
    assert.ok(Math.abs(m.ball.x - (h%2 ? -start : start)) < 1e-9);
    input(m,h,{type:'move',x,y:1.4,side:1,vertical:0});
    until(m,()=>m.events.filter(e=>e.kind==='table').length===2 || !m.ball);
    const hits=m.events.filter(e=>e.kind==='table');
    assert.equal(hits.length,2);
    assert.ok(hits.every(e=>e.valid && e.x*e.y>0));
    assert.ok(hits[0].x*hits[1].x<0);
  }
});

test('service rotates between partners, switches receiver at five, win by two and rematch',()=>{
  const m=humans();
  function score(team) {
    begin(m);
    m.ball={x:.1,y:team?1:-1,z:.021,vx:0,vy:0,vz:-2,gravity:7,ax:0,hitter:team+2,bounced:true};
    step(m,1/120);
  }
  score(0);score(0);
  assert.deepEqual([m.server,m.receiver],[1,2]);
  score(0);score(0);
  assert.deepEqual([m.server,m.receiver],[2,3]);
  score(0);
  assert.deepEqual([m.server,m.receiver],[2,1]);
  m.score=[10,10]; score(1);
  assert.deepEqual([m.server,m.receiver],[1,0]);
  score(1);assert.equal(m.phase,'finished');
  changeSeat(m,2,true);
  begin(m);
  assert.deepEqual(m.score,[0,0]);
  assert.deepEqual(m.bots,[false,false,true,false]);
});

test('three bots play a rally with one person and can take over a departing paddle',t=>{
  t.mock.method(Math,'random',()=>.5);
  const m=newMatch(true);
  begin(m);
  until(m,()=>m.events.filter(e=>e.kind==='racket').length>=4 || !m.ball);
  assert.deepEqual(m.events.filter(e=>e.kind==='racket').map(e=>e.i),[0,1,2,3]);
  changeSeat(m,0,true);
  until(m,()=>m.events.filter(e=>e.kind==='racket').length>=5);
  assert.equal(m.ball.hitter,0);
});

test('online pairs: switch teams, fill four seats, reject fifth, preserve score on leave and rejoin',async t=>{
  const server=createGameServer();
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const clients=[];
  t.after(()=>{for(const c of clients)c.terminate();server.close();});
  async function connect() {
    const c=new WebSocket('ws://127.0.0.1:'+server.address().port+'/dev/ws',{origin:'https://ttennis.arena76.top'});
    clients.push(c);
    await once(c,'open');return c;
  }
  const wait=(c,predicate)=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{c.off('message',read);reject(Error('missing room update'));},6000);
    function read(data) {
      const msg=JSON.parse(data);
      if (!predicate(msg)) return;
      clearTimeout(timer);c.off('message',read);resolve(msg);
    }
    c.on('message',read);
  });
  const [a,b,c,d,e]=await Promise.all(Array.from({length:5},connect));
  a.send('doubles');
  const {id}=await wait(a,x=>x.players===1);
  b.send(id);assert.equal((await wait(b,x=>x.players===2)).seat,1);
  b.send(JSON.stringify({type:'seat',seat:2}));
  await wait(b,x=>x.seat===2 && x.players===2);
  c.send(id);await wait(c,x=>x.players===3);
  d.send(id);await wait(d,x=>x.players===4);
  e.send(id);assert.equal((await wait(e,x=>x.error)).error,'full');
  for(const peer of [a,b,c,d]) {
    peer.send(JSON.stringify({type:'move',x:1.16,y:2,side:0,vertical:0}));
    peer.send(JSON.stringify({type:'ready'}));
  }
  await wait(a,x=>x.match?.phase==='live');
  b.close();
  await wait(a,x=>x.match?.bots[2]);
  e.send(id);
  await wait(e,x=>x.match?.bots[2] && x.seat===2);
  const end=await wait(e,x=>x.match?.phase==='ready' && !x.match.bots[2]);
  assert.deepEqual(end.match.score,[1,0]);
  e.close();
  const after=await wait(a,x=>x.match?.bots[2]);
  assert.deepEqual(after.match.score,[1,0]);
});

test('mixed pairs clear the lane early, hold their wing and recover on the human hit',()=>{
  for (const human of [0,1,2,3]) {
    const bot=human^2, dir=human%2 ? -1 : 1;
    const m=newMatch(true,[0,1,2,3].map(i=>i===bot));
    const p=m.paddles[bot], player=m.paddles[human];
    Object.assign(p,{x:-.4*dir,y:dir*.85});
    Object.assign(player,{x:0,y:dir*1.3});
    const shot=h=>{
      m.ball={hitter:h,x:0,y:0,z:1,vx:0,vy:0,vz:0,ax:0,gravity:1,bounced:false};
    };
    shot(bot);
    for(let k=0;k<50;k++) step(m,1/120);
    assert.ok(p.y*dir>1.95 && p.x*dir<-.85);
    shot(nextSeat(m,bot));
    assert.equal(nextSeat(m,m.ball.hitter),human);
    for(let k=0;k<60;k++) {
      player.x=.63*Math.sin(k*.2);
      step(m,1/120);
      assert.ok(p.x*dir<-.85 && p.y*dir>1.95);
    }
    player.x=.5*dir;
    shot(human);
    step(m,1/120);
    assert.ok(p.y*dir<2.04 && p.x*dir>-.94);
    for(let k=0;k<35;k++) step(m,1/120);
    assert.ok(Math.abs(p.x)<.2 && Math.abs(p.y*dir-1.32)<.01);
  }
});

test('network contact reports a consistent tilt from both ends of the table',()=>{
  for (const id of [0,1,2,3]) {
    const m=humans();
    begin(m);
    const dir=id%2 ? -1 : 1;
    const hitter=[3,0,1,2][id];
    Object.assign(m.paddles[id],{x:0,y:dir});
    m.ball={x:dir*.12,y:dir,z:.15,hitter,bounced:true,vx:0,vy:dir*3,spin:{side:0,vertical:0}};
    input(m,id,{type:'move',x:0,y:1,side:0,vertical:0});
    const event=m.events.at(-1);
    assert.equal(event.i,id);
    assert.ok(event.tilt>0 && event.tilt<=Math.PI/15);
    assert.ok(m.ball.vx*dir>0);
  }
});

test('Shift steers a centred return in local coordinates at every seat',()=>{
  for (const id of [0,1,2,3]) for (const manual of [-1,0,1]) {
    const m=humans(),dir=id%2?-1:1;
    begin(m);
    Object.assign(m.paddles[id],{x:0,y:dir});
    m.ball={x:0,y:dir,z:.15,hitter:[3,0,1,2][id],bounced:true,vx:0,vy:3*dir,spin:{side:0,vertical:0}};
    input(m,id,{type:'move',x:0,y:1,side:0,vertical:0,manual});
    assert.equal(m.ball.hitter,id);
    assert.ok(Math.sign(m.ball.vx*dir)===manual);
    assert.equal(m.events.at(-1).edge,0);
    assert.equal(m.events.at(-1).tilt,manual*Math.PI/15);
  }
});
