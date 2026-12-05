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

// A mixed pair rotates as soon as either partner hits. Remember the exit
// through the opponent's shot so crossing the centre never sends the bot back.
const rotations = new WeakMap();
export function rotatePartner(bot, human, dir, returning, dt) {
  let rotation = rotations.get(bot);
  if (!rotation) {
    const gap = bot.x - human.x;
    let side = Math.abs(gap) > .16 ? Math.sign(gap) : Math.sign(bot.x) || -dir;
    // Stay on the current wing if reaching the other would cross the court.
    if (Math.abs(bot.x) > .38) side = Math.sign(bot.x);
    rotation = {side};
    rotations.set(bot, rotation);
  }

  const {side} = rotation;
  const depth = dir * bot.y;
  let x, y;
  if (!returning) {
    // Clear the hitting line before drifting wide. Never cut across the
    // human's paddle when retreating from a short ball at the net.
    y = 2.04;
    x = side * .94;
    if (depth < 1.76 && (human.x-bot.x)*side > 0) x = bot.x;
  } else {
    // Approach from behind, leaving a paddle's width if the player stays put.
    // Decide once at contact, not on every movement of the mouse.
    if (rotation.readyX === undefined) {
      const lane = Math.abs(human.x) > .2 ? -Math.sign(human.x) : side;
      rotation.readyX = lane * Math.max(.1, .5 + human.x*lane);
      if (Math.abs(human.y*dir-1.32) >= .42) rotation.readyX = 0;
    }
    x = rotation.readyX;
    y = 1.32;
    if ((bot.x-human.x)*(x-human.x) < 0 && human.y*dir > 1.12) {
      y = Math.min(2.12, human.y*dir+.42);
    }
  }
  const dx=x-bot.x, dy=dir*y-bot.y;
  const scale=Math.min(1,dt*(returning ? 4.5 : 4.2)/Math.max(.001,Math.hypot(dx,dy)));
  bot.x+=dx*scale;
  bot.y+=dy*scale;
}

export function resetRotation(bot) {
  rotations.delete(bot);
}

// Plan view: the face normal bisects the reversed approach and the departure.
// Rotating the camera by 180 degrees reverses both vx and dir, not the tilt.
export function faceTilt(dir, incoming, outgoing) {
  const heading = v => Math.atan2(dir*(v?.vx || 0), Math.abs(v?.vy || 0));
  const angle = (heading(outgoing) - heading(incoming)) / 2;
  const limit = Math.PI / 15;
  return Math.max(-limit, Math.min(limit, angle));
}

export function serveTilt(x,y,target,depth) {
  return faceTilt(1,null,{vx:target-x,vy:Math.abs(y)+depth});
}

export function recoverTilt(age) {
  const t=Math.max(0,Math.min(1,(age-.09)/.25));
  return 1-t*t*(3-2*t);
}
