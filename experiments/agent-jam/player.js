// Pull one 400 ms block only when the queue is below 400 ms.
// One work interval owns its requests, scheduled sources and gain.
export class JamPlayer {
  constructor(ctx, destination, request, startBacking = () => {}) {
    Object.assign(this,{ctx,destination,request,startBacking});
    this.stats = {blocks:0, discarded:0, maxAhead:0, gaps:0, waits:[], moods:[]};
  }
  sync({state, endReason, mood, observedAt}) {
    if (Date.now()-observedAt >= 2000 || state !== "working") {
      this.stop(state === "idle" && endReason === "completed" && Date.now()-observedAt < 2000);
      return;
    }
    this.mood = mood;
    this.lastSeen = Date.now();
    if (this.run) return;
    this.clearTail();
    const gain = this.ctx.createGain();
    gain.connect(this.destination);
    const run = this.run = {id:crypto.randomUUID(), gain, sources:new Set(), at:0, seq:0, controller:new AbortController()};
    run.timer = setInterval(()=>this.pump(run), 25);
    this.pump(run);
  }
  async pump(run) {
    if (run !== this.run) return;
    if (Date.now()-this.lastSeen >= 2000) { this.stop(); return; }
    if (run.busy || run.at-this.ctx.currentTime > .4) return;
    run.busy = true;
    const mood = this.mood, began = performance.now();
    try {
      const data = await this.request(run.id,run.seq++,mood,run.controller.signal);
      if (run !== this.run) { this.stats.discarded++; return; }
      if (Date.now()-this.lastSeen >= 2000) { this.stop(); return; }
      const samples = new Int16Array(data);
      if (samples.length !== 38400) throw Error("Incomplete audio block");
      const buffer = this.ctx.createBuffer(2,19200,48000);
      for (let c=0;c<2;c++) {
        const dest = buffer.getChannelData(c);
        for (let i=0;i<dest.length;i++) dest[i] = samples[2*i+c]/32768;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer; src.connect(run.gain);
      run.sources.add(src);
      src.onended = () => { run.sources.delete(src); src.disconnect(); };
      const now = this.ctx.currentTime;
      if (run.at && run.at < now) this.stats.gaps++;
      const at = run.at ? Math.max(now+.01, run.at) : now+.06;
      if (!run.at) this.startBacking(at);
      src.start(at); run.at = at+buffer.duration;
      this.stats.maxAhead = Math.max(this.stats.maxAhead,run.at-now);
      this.stats.blocks++;
      this.stats.waits.push(Math.round(performance.now()-began+(at-now)*1000));
      this.stats.moods.push(mood);
    } catch (err) {
      if (this.run === run) { this.stats.error = String(err); this.stop(); }
    } finally { run.busy = false; }
  }
  clearTail() {
    if (!this.tail) return;
    clearTimeout(this.tail.cleanup);
    for (const src of this.tail.sources) src.stop();
    this.tail.gain.disconnect();
    this.tail = null;
  }
  stop(completed=false) {
    if (!this.run) { if (!completed) this.clearTail(); return; }
    const run = this.tail = this.run; this.run = null;
    clearInterval(run.timer); run.controller.abort();
    if (!completed) { this.clearTail(); return; }
    const at = this.ctx.currentTime;
    run.gain.gain.setValueAtTime(1,at);
    run.gain.gain.linearRampToValueAtTime(0,at+.35);
    for (const src of run.sources) src.stop(at+.35);
    run.cleanup = setTimeout(()=>this.clearTail(),400);
  }
}
