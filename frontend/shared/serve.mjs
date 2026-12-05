// World coordinates. The second player's view rotates both horizontal axes.
export const tossTime = 1;
export const reach = .205;
export function tossHeight(seconds, duration = tossTime) {
  const u = Math.min(seconds / duration, 1);
  // A slow-motion parabola, with the original release and contact heights.
  return .13 + .17 * u + (duration === tossTime ? 3.52 : 4.905 * duration ** 2) * u * (1-u);
}
export function manualAim(value) {
  return Number.isFinite(value) ? Math.max(-1,Math.min(1,value)) : null;
}
export function servePlan(x, paddleX, spin, doubles = false, manual = null) {
  const edge = Math.max(-1, Math.min(1, (x - paddleX) / reach));
  const direction = manualAim(manual) ?? edge;
  const target = doubles ? -.39 + .31 * direction : .68 * direction;
  return {edge, target, firstX:doubles ? Math.max(.08, .75*x) : x*.7 + target*.3,
    depth:1.01 + .14*spin, duration:.89 - .10*spin};
}

// Measure actual travel of the paddle, not mouse speed outside its limits.
export function brushSide(dx) {
  const distance=Math.abs(dx);
  if (distance<=.025) return 0;
  return Math.sign(dx)*Math.min(1,(distance-.025)/.12);
}
