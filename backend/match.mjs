import {tossTime,tossHeight,servePlan,reach} from '../frontend/shared/serve.mjs';
import { orientMotion } from '../frontend/shared/court.mjs';

const sign = i => i === 0 ? 1 : -1;
const clip = (x, min, max) => Math.max(min, Math.min(max, x));
const radius = .02, net = .1525, width = .7625;

export function newMatch() {
  return { score:[0,0], server:0, ready:[false,false], phase:'ready', reason:'',
    paddles:[0,1].map(i => ({x:0,y:sign(i)*1.35,side:0,vertical:0,power:false})),
    ball:null, events:[] };
}

export function input(m, i, msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.type === 'ready' && m.phase !== 'live') {
    m.ready[i] = true;
    if (!m.ready.every(Boolean)) return;
    if (m.phase === 'finished') Object.assign(m,newMatch(),{ready:[true,true]});
    const h = m.server, x = clip(m.paddles[h].x,-.70,.70);
    Object.assign(m.paddles[h],{x,y:sign(h)*1.43});
    m.phase = 'live';
    m.reason = '';
    m.ball = { x,y:sign(h)*1.43,z:.13,hitter:h,serveStage:1,toss:{elapsed:0},
      spin:{side:0,vertical:0},bounced:false };
    return;
  }
  if (msg.type !== 'move' || ![msg.x,msg.y,msg.side,msg.vertical].every(Number.isFinite)) return;
  const p = m.paddles[i];
  const old = {x:p.x,y:p.y};
  Object.assign(p,orientMotion({x:clip(msg.x,-1.17,1.17),y:clip(msg.y,.18,2.25)},i),
    {side:sign(i)*clip(msg.side,-1,1),vertical:clip(msg.vertical,-1,1),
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
  if (!b?.bounced || b.hitter === i || b.z > .44 || b.y*sign(i)<=0) return;
  const p = m.paddles[i];
  const dx=(p.x-old.x)/.205, dy=(p.y-old.y)/.135;
  const bx=(b.x-old.x)/.205, by=(b.y-old.y)/.135;
  const f=clip((bx*dx+by*dy)/(dx*dx+dy*dy || 1),0,1);
  const edge=bx-dx*f;
  if (edge**2 + (by-dy*f)**2 > 1) return;
  const grip=p.short ? .53:1, response=p.short ? .33:1;
  const side=p.side*grip, vertical=p.vertical*grip;
  const x=edge*.76+(p.power ? .36*edge**3:0)+b.spin.side*.18*response;
  const depth=clip(.98-Math.abs(edge)*.17+(p.power ? .15:0)+vertical*.20-b.spin.vertical*.14*response,.42,1.31);
  const g=(6.7+vertical*1.8)*(p.power?1.32:1);
  const t=(clip(.64+Math.abs(b.y)*.12,.68,.94)-vertical*.09)*(p.power ? .61:1)/(p.short ? .94:1);
  const ratio=Math.abs(b.y)/(Math.abs(b.y)+depth);
  const clearance=net+radius+.018-b.z*(1-ratio)-radius*ratio;
  const safe=Math.sqrt(Math.max(0,2*clearance/(g*ratio*(1-ratio))));
  aim(b,x,-sign(i)*depth,Math.max(t,safe),side,vertical,g);
  Object.assign(b,{hitter:i,bounced:false,serveStage:0,powerful:p.power});
  p.power=false;
  m.events.push({kind:'racket',i,x:b.x,y:b.y,z:b.z,side,vertical,edge});
}

function point(m,winner,reason) {
  m.ball=null;
  m.reason=reason;
  m.ready=[false,false];
  m.phase='ready';
  if (winner === null) return;
  m.score[winner]++;
  const [a,b]=m.score;
  if (Math.max(a,b)>=11 && Math.abs(a-b)>=2) m.phase='finished';
  else if (a+b>=20 || (a+b)%2===0) m.server=1-m.server;
}

export function step(m,dt) {
  const b=m.ball;
  if (!b) return;
  const h=b.hitter, r=1-h;
  if (b.toss) {
    const t=b.toss.elapsed=Math.min(tossTime,b.toss.elapsed+dt+1e-12);
    b.z=tossHeight(t);
    if (t<tossTime) return;
    b.toss=null;
    const p=m.paddles[h], grip=p.short ? .53 : 1;
    const vertical=p.vertical*grip, side=p.side*grip;
    const plan=servePlan(b.x,p.x,vertical);
    b.target=plan.target;
    b.depth=plan.depth;
    b.duration=plan.duration;
    aim(b,plan.firstX,sign(h)*.66,.32,side,vertical);
    m.events.push({kind:'racket',i:h,x:b.x,y:b.y,z:b.z,side,vertical,edge:plan.edge});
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
    const valid=Math.abs(b.x)<=width && Math.abs(b.y)<=1.37;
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
