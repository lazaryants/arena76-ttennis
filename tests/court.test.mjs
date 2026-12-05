import test from 'node:test';
import assert from 'node:assert/strict';
import { orientMotion, rotatePartner, faceTilt, serveTilt, recoverTilt } from '../frontend/shared/court.mjs';

test('both players see their own paddle near the bottom', () => {
  for (const seat of [0, 1]) {
    const own = { x: 0, y: seat ? -1.35 : 1.35 };
    assert.equal(orientMotion(own, seat).y, 1.35);
    assert.equal(orientMotion(own, 1 - seat).y, -1.35);
  }
});

test('rightward input from seat 1 travels left for seat 0', () => {
  const local = Object.freeze({ x: .3, y: 1, vx: 2, vy: -1 });
  const world = orientMotion(local, 1);
  assert.deepEqual(world, { x: -.3, y: -1, vx: -2, vy: 1 });
  assert.deepEqual(orientMotion(world, 1), local);
});

test('rotation preserves height and vertical velocity', () => {
  const ball = Object.freeze({x: 1, y: 2, z: .2, vz: -3, ax: 2, ay: -4});
  assert.deepEqual(orientMotion(ball, 0), ball);
  assert.deepEqual(orientMotion(ball, 1), {x: -1, y: -2, z: .2, vz: -3, ax: -2, ay: 4});
});

test('reject invalid seats and non-finite input', () => {
  assert.throws(() => orientMotion({}, 2), RangeError);
  assert.throws(() => orientMotion({x: NaN}, 0), TypeError);
});

test('partner loops behind a wide hitter and settles centrally without chasing the mouse',()=>{
  const bot={x:-.94,y:2.04}, human={x:-.6,y:1.35};
  for(let k=0;k<50;k++) {
    rotatePartner(bot,human,1,true,1/120);
    if (bot.x < -.6) assert.ok(bot.y>1.76);
  }
  assert.ok(Math.abs(bot.x)<.2 && Math.abs(bot.y-1.32)<.01);
  const ready={...bot};
  human.x=.62;
  rotatePartner(bot,human,1,true,1/120);
  assert.deepEqual(bot,ready);
});

test('a level bar reflects a straight or symmetrical shot, angled returns mirror',()=>{
  const incoming={vx:0,vy:3};
  assert.equal(faceTilt(1,incoming,{vx:0,vy:-4}),0);
  assert.equal(faceTilt(1,{vx:1,vy:3},{vx:1,vy:-3}),0);
  const right=faceTilt(1,incoming,{vx:1,vy:-3});
  assert.ok(right>0);
  assert.equal(right,-faceTilt(1,incoming,{vx:-1,vy:-3}));
  assert.equal(right,faceTilt(-1,{vx:0,vy:-3},{vx:-1,vy:3}));
  assert.equal(faceTilt(1,incoming,{vx:5,vy:-1}),Math.PI/15);
});

test('serve follows the target and the bar settles smoothly after contact',()=>{
  assert.ok(serveTilt(.4,1.4,-.35,1)<0);
  assert.equal(serveTilt(.2,1.4,.2,1),0);
  assert.equal(recoverTilt(0),1);
  assert.ok(recoverTilt(.18)>recoverTilt(.23));
  assert.equal(recoverTilt(.35),0);
});
