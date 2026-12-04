// Server coordinates use seat 0's view. Rotate 180° around the vertical
// axis for seat 1. The same operation converts local input back to world space.
// Only cartesian components are transformed, never screen pixels or spin modes.
export function orientMotion(motion, seat) {
  if (seat !== 0 && seat !== 1) throw new RangeError('Expected seat 0 or 1');
  const result = { ...motion };
  for (const key of ['x', 'y', 'vx', 'vy', 'ax', 'ay']) {
    if (!(key in result)) continue;
    if (!Number.isFinite(result[key])) throw new TypeError('Invalid ' + key);
    if (seat === 1 && result[key] !== 0) result[key] *= -1;
  }
  return result;
}
