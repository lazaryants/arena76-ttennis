import test from 'node:test';
import assert from 'node:assert/strict';
import {newMatch,step,input} from '../backend/match.mjs';

const ready=(m,i)=>input(m,i,{type:'ready'});
const move=(m,i,x,extra={})=>input(m,i,{type:'move',x,y:1.35,side:0,vertical:0,...extra});
function run(m,condition) {
  for (let n=0;n<1200 && !condition();n++) step(m,1/120);
  assert.ok(condition());
}
function miss(m) {
  move(m,m.server,0);
  move(m,1-m.server,1);
  ready(m,0); ready(m,1);
  run(m,()=>!m.ball);
}

test('both players must confirm and both can return the ball',()=>{
  const m=newMatch();
  ready(m,0); ready(m,0);
  assert.equal(m.ball,null);
  ready(m,1);
  run(m,()=>m.events.filter(e=>e.kind==='racket').length===3);
  assert.deepEqual(m.events.filter(e=>e.kind==='racket').map(e=>e.i),[0,1,0]);
  assert.deepEqual(m.score,[0,0]);
});

test('two serves then switch ends of service and award a miss',()=>{
  const m=newMatch();
  miss(m); assert.equal(m.server,0);
  miss(m); assert.equal(m.server,1);
  miss(m); assert.deepEqual(m.score,[2,1]);
});

test('deuce, win by two and mutual rematch',()=>{
  const m=newMatch();
  m.score=[10,10];
  miss(m);
  assert.equal(m.server,1);
  assert.equal(m.phase,'ready');
  ready(m,0); ready(m,1);
  m.ball={x:0,y:-1.36,z:.021,vx:0,vy:0,vz:-2,ax:0,gravity:7,hitter:0,bounced:true};
  step(m,1/120);
  assert.deepEqual(m.score,[12,10]);
  assert.equal(m.phase,'finished');
  ready(m,1);
  assert.equal(m.phase,'finished');
  ready(m,0);
  assert.deepEqual(m.score,[0,0]);
  assert.equal(m.phase,'live');
});

test('mirrored input, power and spin on a return',()=>{
  const m=newMatch();
  move(m,1,.5);
  assert.equal(m.paddles[1].x,-.5);
  move(m,1,0,{power:true,vertical:-1,side:.5});
  ready(m,0);ready(m,1);
  run(m,()=>m.ball?.hitter===1);
  assert.equal(m.ball.powerful,true);
  assert.deepEqual(m.ball.spin,{vertical:-1,side:-.5});
});

test('return reports the signed contact offset used to aim, centered serve has zero offset',()=>{
  const m=newMatch();
  move(m,1,.1025);
  ready(m,0); ready(m,1);
  run(m,()=>m.ball?.hitter===1);
  const hits=m.events.filter(e=>e.kind==='racket');
  assert.equal(hits[0].edge,0);
  assert.equal(hits[1].edge,.5);
  assert.ok(m.ball.vx>0);
});

test('either server can aim both edges and change spin late in the toss',()=>{
  for (const seat of [0,1]) for (const edge of [-1,0,1]) for (const spin of [-1,0,1]) for (const side of [-1,0,1]) {
    const m=newMatch(), dir=seat===0?1:-1;
    m.server=seat;
    move(m,seat,.25);
    move(m,1-seat,1.1);
    ready(m,0); ready(m,1);
    for (let i=0;i<60;i++) step(m,1/120);
    assert.ok(m.ball.z>1);
    for (let i=0;i<45;i++) step(m,1/120);
    assert.ok(m.ball.toss);
    move(m,seat,.25-edge*.4,{vertical:spin,side});
    assert.equal(m.ball.x,dir*.25);
    run(m,()=>!m.ball.toss);
    assert.ok(Math.abs(m.events[0].edge-dir*edge)<1e-8);
    assert.equal(m.ball.spin.vertical,spin);
    assert.ok(m.ball.spin.side===dir*side);
    assert.ok(m.events[0].side===dir*side);
    run(m,()=>m.ball?.bounced || !m.ball);
    assert.ok(m.ball?.bounced);
    assert.ok(m.ball.spin.side===dir*side);
    const marks=m.events.filter(e=>e.kind==='table');
    assert.equal(marks.length,2);
    assert.ok(marks[0].y*dir>0 && marks[1].y*dir<0);
    assert.ok(Math.abs(marks[1].x-dir*edge*.68)<.02);
    assert.ok(Math.abs(marks[1].y+dir*(1.01+.14*spin))<.03);
  }
});

import {brushSide} from '../frontend/shared/serve.mjs';

test('small corrections do not spin, larger strokes scale in both directions',()=>{
  assert.equal(brushSide(.02),0);
  assert.equal(brushSide(-.02),0);
  assert.equal(brushSide(.17),1);
  assert.equal(brushSide(-.17),-1);
  assert.ok(brushSide(.08)>.4 && brushSide(.08)<.5);
});

test('one-second toss, curved serve, sideways kick and rubber grip',()=>{
  for (const short of [false,true]) {
    const m=newMatch();
    ready(m,0); ready(m,1);
    move(m,0,0,{side:-1,short});
    move(m,1,1.1);
    for(let n=0;n<119;n++) step(m,1/120);
    assert.ok(m.ball.toss);
    step(m,1/120);
    assert.equal(m.ball.toss,null);
    assert.equal(m.ball.spin.side,short?-.53:-1);
    run(m,()=>m.ball.serveStage===2);
    for(let n=0;n<50;n++) step(m,1/120);
    assert.ok(m.ball.x>.08);
    run(m,()=>m.ball.bounced);
    assert.ok(m.ball.vx<-.7);
  }
});

test('manual aim is bounded, optional and keeps doubles serves diagonal',async()=>{
  const {servePlan,manualAim}=await import('../frontend/shared/serve.mjs');
  assert.equal(manualAim('1'),null);
  assert.equal(manualAim(Infinity),null);
  assert.equal(manualAim(-2),-1);
  assert.equal(servePlan(0,0,0,false,1).target,.68);
  assert.equal(servePlan(0,0,0,false,-1).target,-.68);
  assert.equal(servePlan(0,-.1,0,false,0).target,0);
  assert.ok(servePlan(0,-.1,0,false,null).target>0);
  for (const a of [-1,0,1]) assert.ok(servePlan(0,0,0,true,a).target<0);
});
