import test from "node:test";
import assert from "node:assert/strict";
import {decodeBlock,nextBar,GuidedJam} from "./jam.js";
import {validRequest} from "./jam-worker.mjs";

test("Electron byte views and browser buffers decode to identical stereo samples",()=>{
  const audio = new Int16Array(38400);
  audio[0]=-14500; audio[1]=32767; audio[38399]=-32768;
  const bytes = new Uint8Array(audio.buffer);
  for (const start of [0,1,12]) {
    const pool = new Uint8Array(bytes.length+20);
    pool.set(bytes,start);
    assert.deepEqual(decodeBlock(pool.subarray(start,start+bytes.length)),audio);
  }
  assert.deepEqual(decodeBlock(audio.buffer),audio);
  assert.throws(()=>decodeBlock(bytes.subarray(1)),/Invalid/);
});
test("joining mid-phrase selects the next chord on the actual track clock",()=>{
  for (const bpm of [84,120,150,177]) {
    const step = 15/bpm;
    const track = {score:{step:43},bpm,at:43*step};
    const join=nextBar(track,42*step);
    assert.equal(join.bar,3);
    assert.ok(Math.abs(join.at-48*step)<1e-6);
    track.score.step=64;track.at=64*step;
    assert.equal(nextBar(track,track.at-.1).bar,1);
  }
});
test("worker accepts only bounded music controls",()=>{
  const req={id:crypto.randomUUID(),seq:0,bar:3,bpm:120,mood:"reading"};
  assert.ok(validRequest(req));
  for (const change of [{mood:"arbitrary text"},{bar:4},{bpm:0},{seq:-1},{id:"path"}])
    assert.ok(!validRequest({...req,...change}));
});
test("disconnect during warmup discards a late answer without scheduling playback",async()=>{
  const node=()=>({gain:{},frequency:{},Q:{},connect(other){return other;},disconnect(){}});
  const context={state:"running",currentTime:0,createGain:node,createBiquadFilter:node};
  let done;
  const player=new GuidedJam({context,master:node()},{score:{step:1},at:.1,bpm:120},()=>new Promise(resolve=>{done=resolve;}),()=>{});
  const live={connected:true,wasAudible:true,lastSeen:Date.now()};
  player.sync(live,true);
  const run=player.run;
  player.sync({...live,connected:false},true);
  done();await Promise.resolve();
  assert.equal(player.run,null);assert.ok(run.controller.signal.aborted);assert.equal(run.sources.size,0);
});
