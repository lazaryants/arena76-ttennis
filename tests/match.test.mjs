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

test('return reports the signed contact offset used to aim, serve has no offset',()=>{
  const m=newMatch();
  move(m,1,.1025);
  ready(m,0); ready(m,1);
  run(m,()=>m.ball?.hitter===1);
  const hits=m.events.filter(e=>e.kind==='racket');
  assert.equal(hits[0].edge,undefined);
  assert.equal(hits[1].edge,.5);
  assert.ok(m.ball.vx>0);
});
