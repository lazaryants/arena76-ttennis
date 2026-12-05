// A short window of actual paddle travel (metres), independent of pointer rate.
// Slow tracking and brief sensor jitter should not trigger a swing.
const windowMs=75;
const unit=x=>Number.isFinite(x) ? Math.min(1,Math.max(0,x)) : 0;
const strength=v=>unit((v-2.6)/4.4);

export function recordTravel(samples,time,dx,dy,elapsed) {
  if (elapsed<=0 || elapsed>windowMs) samples.length=0;
  else samples.push({time,dx,dy,elapsed});
  while (samples.length && time-samples[0].time>=windowMs) samples.shift();
}

export function readSwing(samples,now,serve=false) {
  if (!samples.length) return null;
  let x=0,y=0;
  for (const s of samples) {
    const fraction=unit((windowMs-(now-s.time))/s.elapsed);
    x+=s.dx*fraction;
    y+=s.dy*fraction;
  }
  const fade=unit((windowMs-(now-samples.at(-1).time))/45);
  const vx=x*1000/windowMs*(serve?2.6:1), vy=y*1000/windowMs;
  return {forward:strength(-vy)*fade,back:strength(vy)*fade,
    left:strength(-vx)*fade,right:strength(vx)*fade};
}

// Apply the same limits on the server and in the local game.
// A click already requests full speed, so the swing only adds spin then.
export function swingShot(side,vertical,power,swing,serve=false) {
  const pace=power || serve ? 1 : 1+.22*unit(swing?.forward);
  const lateral=unit(side<0 ? swing?.left : swing?.right);
  const brush=serve ? 0 : unit(vertical<0 ? swing?.back : swing?.forward);
  return {side:side*(1+.35*lateral),vertical:vertical*(1+.30*brush),pace,
    boosted:pace>1.01 || Math.abs(side*lateral)>.04 || Math.abs(vertical*brush)>.04};
}
