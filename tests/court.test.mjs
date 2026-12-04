import test from 'node:test';
import assert from 'node:assert/strict';
import { orientMotion } from '../frontend/shared/court.mjs';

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
