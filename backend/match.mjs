import {swingShot} from '../frontend/shared/swing.mjs';
import {tossTime,tossHeight,servePlan,reach,manualAim} from '../frontend/shared/serve.mjs';
import { faceTilt, serveTilt, orientMotion, rotatePartner, resetRotation } from '../frontend/shared/court.mjs';

// Keep transient input out of the public match snapshots.
const swings=new WeakMap();
const sign = i => i % 2 === 0 ? 1 : -1;
const clip = (x, min, max) => Math.max(min, Math.min(max, x));
const radius = .02, net = .1525, width = .7625;

export function newMatch(doubles=false, bots=doubles?[false,true,true,true]:[false,false]) {
  const m={doubles,bots:[...bots],score:[0,0],server:0,receiver:1,switched:false,
    ready:[...bots],phase:'ready',reason:'',ball:null,events:[],
    paddles:bots.map((_,i)=>({x:doubles?sign(i)*(i<2 ? .43:-.5):0,
      y:sign(i)*(i<2?1.35:1.65),side:0,vertical:0,power:false}))};
  return m;
}

// Player IDs alternate between teams. XOR 2 gives the partner.
export function nextSeat(m,h) {
  if (!m.doubles) return 1-h;
  if (h===m.server) return m.receiver;
  if (h===m.receiver) return m.server^2;
  return h===(m.server^2) ? m.receiver^2 : m.server;
}

export function changeSeat(m,i,bot) {
  swings.delete(m.paddles[i]);
  m.bots[i]=bot;
  resetRotation(m.paddles[i]);
  if (m.doubles) resetRotation(m.paddles[i^2]);
  Object.assign(m.paddles[i],{side:0,vertical:0,power:false,manual:null,short:false});
  if (m.phase!=='live') m.ready=[...m.bots];
}

// Each bot moves its own paddle. Only the legal receiver can intercept the ball.
function moveBots(m,dt) {
  const b=m.ball, next=nextSeat(m,b.hitter);
  for (let i=0;i<4;i++) {
    if (!m.bots[i]) continue;
    const p=m.paddles[i], dir=sign(i);
    if (b.toss && i===b.hitter) continue;
    const partner=i^2;
    if (!m.bots[partner] && i!==next) {
      p.tracking=null;
      rotatePartner(p,m.paddles[partner],dir,b.hitter===partner && !b.toss,dt);
      continue;
    }
    resetRotation(p);
    let x=dir*(i<2 ? .52:-.52), y=dir*1.72;
    if (i===next) {
      x=dir*.43; y=dir*1.3;
      if (!b.toss && b.serveStage!==1) {
        if (p.tracking!==b.hitter) {
          p.tracking=b.hitter;
          p.bias=(Math.random()-.5)*.23;
          if (Math.random()<.065) p.bias+=Math.sign(p.bias||1)*.27;
          p.vertical=(Math.random()-.47)*1.15;
          p.side=(Math.random()-.5)*.75;
        }
        const t=b.bounced ? 0 : Math.max(0,(b.vz+Math.sqrt(Math.max(0,b.vz**2+2*b.gravity*(b.z-radius))))/b.gravity);
        const ahead=t+.055;
        x=clip(b.x+b.vx*ahead+b.ax*ahead**2/2+p.bias,-1.13,1.13);
        y=dir*clip(dir*(b.y+b.vy*ahead),.3,1.85);
      }
    } else {
      p.tracking=null;
      if ((next%2)===(i%2)) x=m.paddles[next].x>0?-.63:.63;
    }
    const ratio=Math.min(1,dt*2.9/Math.max(.001,Math.hypot(x-p.x,y-p.y)));
    p.x+=(x-p.x)*ratio;
    p.y+=(y-p.y)*ratio;
  }
}

export function input(m, i, msg) {
  if (m.bots[i] || !msg || typeof msg !== 'object') return;
  if (msg.type === 'ready' && m.phase !== 'live') {
    m.ready[i] = true;
    if (!m.ready.every(Boolean)) return;
    if (m.phase === 'finished') Object.assign(m,newMatch(m.doubles,m.bots),{ready:m.ready.map(()=>true)});
    const h=m.server, dir=sign(h), p=m.paddles[h];
    const x=m.doubles && m.bots[h] ? dir*.43 : clip(p.x,-.70,.70);
    for (const paddle of m.paddles) {
      swings.delete(paddle);
      paddle.tracking=null;
      resetRotation(paddle);
    }
    if (m.bots[h]) {
      p.vertical=Math.random()*.9-.45;
      p.side=Math.random()*.7-.35;
      p.power=false;
    }
    Object.assign(m.paddles[h],{x,y:sign(h)*1.43});
    if (m.bots[h]) p.x+=dir*(Math.random()-.5)*.28;
    m.phase = 'live';
    m.reason = '';
    m.ball = { x,y:sign(h)*1.43,z:.13,hitter:h,serveStage:1,toss:{elapsed:0},
      spin:{side:0,vertical:0},bounced:false };
    return;
  }
  if (msg.type !== 'move' || ![msg.x,msg.y,msg.side,msg.vertical].every(Number.isFinite)) return;
  const p = m.paddles[i];
  const old = {x:p.x,y:p.y};
  if (msg.swing && m.phase==='live') swings.set(p,{value:msg.swing,remaining:.075});
  else swings.delete(p);
  Object.assign(p,orientMotion({x:clip(msg.x,-1.17,1.17),y:clip(msg.y,.18,2.25)},i%2),
    {manual:manualAim(msg.manual),side:sign(i)*clip(msg.side,-1,1),vertical:clip(msg.vertical,-1,1),
      power:msg.power === true,short:msg.short === true});
  if (m.ball?.toss && i===m.server) {
    p.x=clip(p.x,m.ball.x-reach,m.ball.x+reach);
    p.y=m.ball.y;
  }
  contact(m,i,old);
}

function aim(b,x,y,t,side=0,vertical=0,g=6.7) {
  b.ax = side*1.8;
  b.gravity = g;
  b.vx = (x-b.x)/t - b.ax*t*(b.serveStage ? .5 : .33);
  b.vy = (y-b.y)/t;
  b.vz = (radius-b.z)/t + g*t/2;
  b.spin = {side,vertical};
}

function contact(m,i,old) {
  const b = m.ball;
  if (!b?.bounced || nextSeat(m,b.hitter) !== i || b.z > .44 || b.y*sign(i)<=0) return;
  const p = m.paddles[i];
  const dx=(p.x-old.x)/.205, dy=(p.y-old.y)/.135;
  const bx=(b.x-old.x)/.205, by=(b.y-old.y)/.135;
  const f=clip((bx*dx+by*dy)/(dx*dx+dy*dy || 1),0,1);
  const edge=bx-dx*f;
  if (edge**2 + (by-dy*f)**2 > 1) return;
  const grip=p.short ? .53:1, response=p.short ? .33:1;
  const shot=swingShot(p.side*sign(i),p.vertical,p.power,swings.get(p)?.value);
  const side=sign(i)*shot.side*grip, vertical=shot.vertical*grip;
  swings.delete(p);
  const direction=p.manual==null ? edge : sign(i)*p.manual;
  const x=direction*.76+(p.power ? .36*edge**3:0)+b.spin.side*.18*response;
  const depth=clip(.98-Math.abs(edge)*.17+(p.power ? .15:0)+vertical*.20-b.spin.vertical*.14*response,.42,1.31);
  const g=(6.7+vertical*1.8)*(p.power?1.32:1);
  const t=(clip(.64+Math.abs(b.y)*.12,.68,.94)-vertical*.09)*(p.power ? .61:1/shot.pace)/(p.short ? .94:1);
  const ratio=Math.abs(b.y)/(Math.abs(b.y)+depth);
  const clearance=net+radius+.018-b.z*(1-ratio)-radius*ratio;
  const safe=Math.sqrt(Math.max(0,2*clearance/(g*ratio*(1-ratio))));
  const incoming={vx:b.vx,vy:b.vy};
  aim(b,x,-sign(i)*depth,Math.max(t,safe),side,vertical,g);
  Object.assign(b,{hitter:i,bounced:false,serveStage:0,powerful:p.power});
  p.power=false;
  m.events.push({kind:'racket',i,boosted:shot.boosted,x:b.x,y:b.y,z:b.z,side,vertical,edge,tilt:p.manual==null ? faceTilt(sign(i),incoming,b) : p.manual*Math.PI/15});
}

function point(m,winner,reason) {
  m.ball=null;
  m.reason=reason;
  m.ready=[...m.bots];
  m.phase='ready';
  if (winner === null) return;
  m.score[winner%2]++;
  const [a,b]=m.score;
  if (Math.max(a,b)>=11 && Math.abs(a-b)>=2) m.phase='finished';
  else {
    if (a+b>=20 || (a+b)%2===0) {
      const previous=m.server;
      m.server=m.receiver;
      m.receiver=m.doubles ? previous^2 : previous;
    }
    if (m.doubles && !m.switched && Math.max(a,b)===5) {
      m.switched=true;
      m.receiver^=2;
      m.reason+=' Смена принимающего.';
    }
  }
}

export function step(m,dt) {
  const b=m.ball;
  if (!b) return;
  const h=b.hitter, r=nextSeat(m,h);
  for (const paddle of m.paddles) {
    const swing=swings.get(paddle);
    if (swing && (swing.remaining-=dt)<=0) swings.delete(paddle);
  }
  if (m.doubles) moveBots(m,dt);
  if (b.toss) {
    const t=b.toss.elapsed=Math.min(tossTime,b.toss.elapsed+dt+1e-12);
    b.z=tossHeight(t);
    if (t<tossTime) return;
    b.toss=null;
    const p=m.paddles[h], grip=p.short ? .53 : 1;
    const shot=swingShot(sign(h)*p.side,p.vertical,false,swings.get(p)?.value,true);
    const vertical=p.vertical*grip, side=sign(h)*shot.side*grip;
    swings.delete(p);
    const dir=sign(h);
    const plan=servePlan(b.x*dir,p.x*dir,vertical,m.doubles,p.manual);
    plan.firstX*=dir;
    plan.target*=dir;
    plan.edge*=dir;
    b.target=plan.target;
    b.depth=plan.depth;
    b.duration=plan.duration;
    aim(b,plan.firstX,sign(h)*.66,.32,side,vertical);
    m.events.push({kind:'racket',i:h,boosted:shot.boosted,x:b.x,y:b.y,z:b.z,side,vertical,edge:plan.edge,
      tilt:p.manual==null ? serveTilt(dir*b.x,b.y,dir*plan.target,plan.depth) : p.manual*Math.PI/15});
    return;
  }
  const prev=b.y;
  b.x+=b.vx*dt+b.ax*dt*dt/2;
  b.y+=b.vy*dt;
  b.z+=b.vz*dt-b.gravity*dt*dt/2;
  b.vx+=b.ax*dt;
  b.vz-=b.gravity*dt;
  if (prev*sign(h)>0 && b.y*sign(h)<=0 && Math.abs(b.x)<=width+net && b.z<=net+radius) {
    if (b.z<net-.014) return point(m,r,'Мяч попал в сетку.');
    b.netTouched=true;
    b.vy*=.8; b.vz*=.6;
  }
  if (b.z<=radius && b.vz<0) {
    b.z=radius;
    const valid=Math.abs(b.x)<=width && Math.abs(b.y)<=1.37 &&
      (!m.doubles || !b.serveStage || b.x*b.y>=0);
    m.events.push({kind:'table',x:b.x,y:b.y,valid});
    if (b.bounced) return point(m,h,valid?'Два отскока.':'Мяч не вернули.');
    if (!valid || (b.y*sign(h)>0)!==(b.serveStage===1)) return point(m,r,'Аут.');
    if (b.serveStage===1) {
      b.serveStage=2;
      aim(b,b.target,-sign(h)*b.depth,b.duration,b.spin.side,b.spin.vertical);
      return;
    }
    if (b.serveStage===2 && b.netTouched) return point(m,null,'Касание сетки. Переподача.');
    b.bounced=true;
    b.serveStage=0;
    b.vz*=-.72+b.spin.vertical*.09;
    b.vx+=b.spin.side*.66;
    b.vy*=1+b.spin.vertical*.34;
  }
  contact(m,r,m.paddles[r]);
  if (Math.abs(b.x)>1.54 || Math.abs(b.y)>2.44) point(m,b.bounced?h:r,'Мяч не вернули.');
}
