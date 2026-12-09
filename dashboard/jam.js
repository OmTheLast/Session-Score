import {moodFor} from "./jam-moods.js";

// The track's next unscheduled sixteenth is the reference, even when enabling mid-turn.
export function nextBar(track, now) {
  const step = track.score.step;
  const duration = 240 / track.bpm;
  let bar = Math.ceil(step/16);
  let at = track.at + (bar*16-step)*duration/16;
  while (at < now + .32) { bar++; at += duration; }
  return {bar:bar%4, at, bpm:track.bpm};
}

// Electron sends Uint8Array views. Browser fetch returns an ArrayBuffer.
export function decodeBlock(data) {
  const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer,data.byteOffset,data.byteLength) : new Uint8Array(data);
  if (bytes.byteLength !== 76800) throw Error("Invalid Agent Jam audio");
  return bytes.byteOffset % 2 ? new Int16Array(bytes.slice().buffer) : new Int16Array(bytes.buffer,bytes.byteOffset,38400);
}

export class GuidedJam {
  constructor(audio,track,request,status) {
    Object.assign(this,{audio,track,request,status});
    this.level = 60;
    this.recent = [];
  }
  action(kind,session) {
    if (this.run) this.recent.push({kind,session,t:Date.now()});
  }
  setLevel(level) {
    this.level = level;
    if (this.run) this.run.volume.gain.setTargetAtTime(level/100,this.audio.context.currentTime,.025);
  }
  sync(live, enabled) {
    const ctx = this.audio.context;
    if (!enabled || !live.connected || !live.wasAudible || !this.track.score || ctx?.state !== "running") {
      this.stop(enabled && live.connected && live.state === "idle" && live.endReason === "completed");
      return;
    }
    this.live = live;
    if (this.run && this.run.score === this.track.score && this.run.bpm === this.track.bpm) return;
    this.stop();
    const run = this.run = {id:crypto.randomUUID(),seq:0,score:this.track.score,bpm:this.track.bpm,
      controller:new AbortController(),sources:new Set(),filter:ctx.createBiquadFilter(),
      volume:ctx.createGain(),normalize:ctx.createGain(),fade:ctx.createGain()};
    run.filter.type = "highpass"; run.filter.frequency.value = 130;
    run.filter.Q.value = -3;
    run.volume.gain.value = this.level/100;
    run.filter.connect(run.normalize).connect(run.volume).connect(run.fade).connect(this.audio.master);
    this.status("Loading the local music model…");
    run.timer = setInterval(()=>this.pump(run),25);
    this.pump(run);
  }
  current(run) {
    return run === this.run && this.live.connected && this.live.wasAudible &&
      this.track.score === run.score && this.track.bpm === run.bpm &&
      Date.now()-this.live.lastSeen < 2000 && this.audio.context.state === "running";
  }
  async pump(run) {
    if (this.run !== run) return;
    if (!this.current(run)) { this.stop(); return; }
    const ctx = this.audio.context;
    if (run.busy || run.at-ctx.currentTime > .4) return;
    run.busy = true;
    try {
      if (run.at === undefined) {
        await this.request({warm:true},run.controller.signal);
        if (!this.current(run)) return;
        Object.assign(run,nextBar(this.track,ctx.currentTime));
        this.status("Ready · joining on the next bar");
        return;
      }
      const now = Date.now();
      this.recent = this.recent.filter(e=>now-e.t < 8000 && this.live.activeSessions.has(e.session)).slice(-64);
      const mood = moodFor(this.recent,now);
      const data = await this.request({id:run.id,seq:run.seq++,mood,bpm:run.bpm,bar:run.bar},run.controller.signal);
      if (!this.current(run)) return;
      if (run.at < ctx.currentTime+.005) {
        // A late block would shift every later chord. Rejoin on a new bar instead.
        if (run.seq === 1 && run.retry) throw Error("Generation too slow");
        run.retry = true; run.seq = 0; run.id = crypto.randomUUID();
        Object.assign(run,nextBar(this.track,ctx.currentTime+.4));
        this.status("Catching up · rejoining on the beat");
        return;
      }
      const pcm = decodeBlock(data);
      const buffer = ctx.createBuffer(2,19200,48000);
      let power = 0;
      for (let ch=0;ch<2;ch++) {
        const output = buffer.getChannelData(ch);
        for (let i=0;i<output.length;i++) {
          const sample = output[i] = pcm[2*i+ch]/32768;
          power += sample*sample;
        }
      }
      // Adapt slowly to level differences between moods. Never amplify silence.
      const rms = Math.sqrt(power/pcm.length);
      const gain = Math.min(3, .095/Math.max(.03,rms));
      run.normalize.gain.setTargetAtTime(gain,run.at,.65);
      const src = ctx.createBufferSource();
      src.buffer = buffer; src.connect(run.filter); run.sources.add(src);
      src.onended = ()=>{run.sources.delete(src); src.disconnect();};
      src.start(run.at);
      run.at += buffer.duration;
      run.retry = false;
      this.status("Playing · "+mood+" · "+run.bpm+" BPM");
    } catch {
      if (this.run === run) {
        this.stop();
        this.status("Agent Jam stopped. Check the local model and try again. Your regular mix is still available.",true);
      }
    } finally { run.busy = false; }
  }
  clearTail() {
    if (!this.tail) return;
    clearTimeout(this.tail.cleanup);
    this.tail.fade.disconnect();
    for (const source of this.tail.sources) source.stop();
    this.tail = null;
  }
  stop(completed=false) {
    if (!this.run) { if (!completed) this.clearTail(); return; }
    const run = this.tail = this.run;
    this.run = null; this.recent = [];
    clearInterval(run.timer); run.controller.abort();
    if (!completed) { this.clearTail(); return; }
    const at = this.audio.context.currentTime;
    run.fade.gain.setValueAtTime(1,at);
    run.fade.gain.linearRampToValueAtTime(0,at+.35);
    for (const source of run.sources) source.stop(at+.35);
    run.cleanup = setTimeout(()=>this.clearTail(),400);
  }
}
