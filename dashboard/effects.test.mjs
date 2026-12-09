import {test} from "node:test";
import assert from "node:assert/strict";
import {routeFor, filterTarget, delaySeconds, addEffects, EFFECT_DEFAULTS} from "./effects.js";
import {preset, validateConfig} from "./model.js";
import {AudioEngine} from "./audio.js";
import {assets} from "./assets.mjs";

function fakeAudio() {
  const nodes = [];
  const param = () => ({value: 1, events: [], setValueAtTime(v,t) { this.value=v; this.events.push(["set",v,t]); },
    linearRampToValueAtTime(v,t) { this.value=v; this.events.push(["ramp",v,t]); },
    cancelScheduledValues(t) { this.events.push(["cancel",t]); }, setTargetAtTime(v) { this.value=v; }});
  const node = kind => { const n={kind,to:[],gain:param(),frequency:param(),Q:param(),delayTime:param(),playbackRate:param(),
    connect(other){this.to.push(other);return other;},disconnect(){this.to=[];},start(){},stop(){this.stopped=true;}};nodes.push(n);return n; };
  const context = {sampleRate:8000,currentTime:0,createGain:()=>node("gain"),createBiquadFilter:()=>node("filter"),
    createDelay:()=>node("delay"),createConvolver:()=>node("convolver"),createBufferSource:()=>node("source"),
    createBuffer:(channels,length)=>({getChannelData:()=>new Float32Array(length)})};
  const audio=new AudioEngine(); audio.context=context;audio.master=node("master");
  return {audio,nodes};
}

test("drums stay dry, bass stays out of reverb, delay follows tempo",()=>{
  assert.deepEqual([routeFor("kick","drums"),routeFor("bass","bass"),routeFor("piano","keys")],["drums","low","wet"]);
  assert.equal(delaySeconds(120),.375);assert.equal(delaySeconds(60),.75);
  assert.equal(filterTarget({recent:40}).cutoff,9000);assert.equal(filterTarget({repeats:6}).q,9);
});
test("real engine routes notes without replacing master and cancels effects on stop",()=>{
  const {audio,nodes}=fakeAudio(),master=audio.master;
  const effects=addEffects(audio);
  audio.hit("piano",0,60,.1,1,.3,"keys"); audio.hit("kick",0,60,.2,1,.2,"drums");
  assert.equal(audio.master,master);assert.equal(effects.state().ducks,1);
  assert.ok(nodes.some(n=>n.kind==="convolver" && n.to.length));
  audio.stop();
  assert.equal(effects.state().connected,false);
  assert.ok(nodes.filter(n=>["convolver","delay","source"].includes(n.kind)).every(n=>n.kind==="source"?n.stopped:!n.to.length));
  const oldEffects=nodes.filter(n=>["convolver","delay"].includes(n.kind));
  audio.hit("piano",0,60,.4,1,.3,"keys");
  assert.ok(oldEffects.every(n=>!n.to.length),"restart must not reconnect stored echoes");
});
test("completion fades the full effects output; disabled effects bypass it",()=>{
  const {audio,nodes}=fakeAudio(); const fx=addEffects(audio);
  audio.hit("piano",0,60,.1,1,2,"keys"); audio.context.currentTime=.2; audio.release(.8);
  const output=nodes.find(n=>n.to.includes(audio.master));
  assert.deepEqual(output.gain.events.at(-1),["ramp",0,1]);
  fx.configure({...EFFECT_DEFAULTS,enabled:false});
  assert.equal(fx.input("piano","keys",1,60),audio.master);
  assert.equal(fx.state().connected,false);
});
test("activity and controls steer the filter and echo, and saved settings round-trip",()=>{
  let now=0;const {audio,nodes}=fakeAudio();const fx=addEffects(audio,{now:()=>now});
  const settings={...EFFECT_DEFAULTS,movement:100,reverb:40,delay:20,duck:55};fx.configure(settings);
  for(let i=0;i<30;i++)fx.action(i<6?"repeat":"read");fx.steer(120);
  fx.input("piano","keys",0,60);
  const filter=nodes.find(n=>n.kind==="filter");const delay=nodes.find(n=>n.kind==="delay");
  assert.equal(filter.frequency.value,9000);assert.equal(filter.Q.value,9);assert.equal(delay.delayTime.value,.375);
  now=31_000;fx.steer(60);assert.equal(filter.frequency.value,900);assert.equal(delay.delayTime.value,.75);
  const config=preset("electronic");config.effects=settings;
  assert.deepEqual(validateConfig(config).effects,settings);
  delete config.effects;assert.deepEqual(validateConfig(config).effects,EFFECT_DEFAULTS);
  config.effects={...settings,delay:101};assert.throws(()=>validateConfig(config),/effect level/);
  config.effects={...settings,enabled:"yes"};assert.throws(()=>validateConfig(config),/switch/);
});
test("dashboard and Mac asset allowlist include effects",()=>assert.deepEqual(assets.get("/effects.js"),["effects.js","text/javascript"]));
