import test from 'node:test';
import assert from 'node:assert/strict';
import {recordTravel,readSwing,swingShot} from '../frontend/shared/swing.mjs';
import {newMatch,input,step} from '../backend/match.mjs';

function swipe(x,y,n=5,delay=0,serve=false) {
  const samples=[];
  for(let i=1;i<=n;i++) recordTravel(samples,75*i/n,x/n,y/n,75/n);
  return readSwing(samples,75+delay,serve);
}
test('speed is gradual, independent of polling rate and fades after stopping',()=>{
  assert.equal(swipe(0,-.15).forward,0);
  const mid=swipe(0,-.33).forward;
  assert.ok(mid>0 && mid<1);
  assert.ok(Math.abs(mid-swipe(0,-.33,75).forward)<1e-8);
  assert.equal(swipe(0,-.65).forward,1);
  assert.equal(swipe(0,-.65,5,80).forward,0);
});
test('a forward stroke accelerates a flat shot, a diagonal adds two spins, a cut adds no speed',()=>{
  const swing=swipe(.6,-.6);
  const flat=swingShot(0,0,false,swing);
  assert.equal(flat.pace,1.22);
  assert.equal(flat.vertical,0);
  assert.equal(flat.side,0);
  const combined=swingShot(1,1,false,swing);
  assert.equal(combined.vertical,1.3);
  assert.equal(combined.side,1.35);
  assert.equal(swingShot(1,1,true,swing).pace,1);
  const cut=swingShot(0,-1,false,swipe(0,.6));
  assert.equal(cut.vertical,-1.3);
  assert.equal(cut.pace,1);
  assert.equal(swingShot(0,-1,false,swing).vertical,-1);
});
test('a short fast sideways serve adds spin without increasing service speed',()=>{
  const shot=swingShot(-1,1,false,swipe(-.19,0,5,0,true),true);
  assert.ok(shot.side < -1.25);
  assert.equal(shot.vertical,1);
  assert.equal(shot.pace,1);
});
function hit(seat,swing,power=false,delay=0) {
  const m=newMatch(), dir=seat ? -1:1;
  m.phase='live';
  m.ball={x:0,y:dir*1.35,z:.16,vx:0,vy:dir*2,vz:0,ax:0,gravity:7,
    hitter:1-seat,bounced:true,spin:{side:0,vertical:0}};
  if(delay) {
    m.paddles[seat].x=dir*.8;
    input(m,seat,{type:'move',x:.8,y:1.35,side:1,vertical:1,swing});
    for(let i=0;i<delay;i++) step(m,1/120);
    m.paddles[seat].x=0;
    m.paddles[seat].y=m.ball.y;
    step(m,1/120);
  } else input(m,seat,{type:'move',x:0,y:1.35,side:1,vertical:1,swing,power});
  assert.equal(m.ball.hitter,seat);
  return m;
}
test('network swing is bounded and mirrored, stale boosts expire and click stays strongest',()=>{
  for(const seat of [0,1]) {
    const ordinary=hit(seat), fast=hit(seat,{forward:100,right:20}), smash=hit(seat,null,true);
    assert.ok(Math.abs(fast.ball.vy)>Math.abs(ordinary.ball.vy));
    assert.ok(Math.abs(smash.ball.vy)>Math.abs(fast.ball.vy));
    assert.equal(fast.ball.spin.side,seat?-1.35:1.35);
    assert.equal(fast.ball.spin.vertical,1.3);
    assert.equal(fast.events.at(-1).boosted,true);
    assert.equal(hit(seat,{forward:1},false,11).events.at(-1).boosted,false);
  }
});
