import test from 'node:test';
import assert from 'node:assert/strict';
import {padMotion} from '../frontend/shared/touchpad.mjs';

const down=()=>({clientX:100,clientY:50,x:100,y:50,timeStamp:10});
const point=(clientX,clientY,timeStamp=100)=>({clientX,clientY,timeStamp});
test('a short tap tolerates jitter without moving the paddle, a hold does nothing',()=>{
  assert.deepEqual(padMotion(down(),point(101,52)),{dx:0,dy:0,tap:true});
  assert.deepEqual(padMotion(down(),point(100,50,251)),{dx:0,dy:0,tap:false});
});
test('relative moves accumulate and a swipe back to origin cannot arm power',()=>{
  const s=down();
  assert.deepEqual(padMotion(s,point(120,40)),{dx:20,dy:-10,tap:false});
  assert.deepEqual(padMotion(s,point(128,46)),{dx:8,dy:6,tap:false});
  assert.deepEqual(padMotion(s,point(100,50)),{dx:-28,dy:4,tap:false});
});
