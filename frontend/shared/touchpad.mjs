// Like the volleyball pad, a swipe is relative and never becomes a tap
// again after leaving the tolerance circle. Use CSS pixels, not device pixels.
export function padMotion(start, event) {
  const dx = event.clientX - start.clientX, dy = event.clientY - start.clientY;
  if (Math.hypot(dx,dy) > 4) start.dragging = true;
  const tap = !start.dragging && event.timeStamp - start.timeStamp <= 240;
  if (!start.dragging) return {dx:0, dy:0, tap};
  const delta = {dx:event.clientX-start.x, dy:event.clientY-start.y, tap:false};
  start.x=event.clientX;
  start.y=event.clientY;
  return delta;
}

export function bindPad(pad, move, tap) {
  let start;
  pad.addEventListener('pointerdown', e => {
    if (start || e.button !== 0) return;
    pad.setPointerCapture(e.pointerId);
    start={id:e.pointerId,clientX:e.clientX,clientY:e.clientY,x:e.clientX,y:e.clientY,
      timeStamp:e.timeStamp, width:pad.clientWidth, height:pad.clientHeight};
    pad.classList.add('pressed');
  });
  function update(e) {
    const delta=padMotion(start,e);
    if (delta.dx || delta.dy) {
      move(delta.dx*2.34/Math.min(245,start.width*.72),
        delta.dy*2.07/Math.min(156,start.height*.82),e,start.timeStamp);
    }
    return delta.tap;
  }
  pad.addEventListener('pointermove', e => {
    if (start?.id === e.pointerId) update(e);
  });
  function end(e) {
    if (start?.id !== e.pointerId) return;
    const tapped=e.type==='pointerup' && update(e);
    start=null;
    pad.classList.remove('pressed');
    if (tapped) tap();
  }
  for (const name of ['pointerup','pointercancel','lostpointercapture']) pad.addEventListener(name,end);
}
