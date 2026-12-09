// One effects chain for both live playback and the explicitly fictional web demo.
export const EFFECT_DEFAULTS = {enabled: true, reverb: 15, delay: 12, movement: 50, duck: 30};
export const EFFECT_LABELS = {reverb: "Reverb", delay: "Echo", movement: "Activity brightness", duck: "Kick ducking"};
export const ACTIVITY_MS = 30_000;
export function routeFor(sound, bus) {
  if (bus === "drums" || ["kick", "snare", "clap", "hat", "openhat", "rim"].includes(sound)) return "drums";
  if (bus === "bass" || sound === "bass" || sound === "sub") return "low";
  return "wet";
}
export function filterTarget({recent = 0, repeats = 0} = {}) {
  const busy = Math.min(1, Math.max(0, recent) / 25);
  const tension = Math.min(1, Math.max(0, repeats) / 6);
  return {cutoff: Math.round(900 * 10 ** busy), q: Math.round((.7 + tension * 8.3) * 100) / 100};
}
export const delaySeconds = bpm => 60 / bpm * .75;
export function validateEffects(value = EFFECT_DEFAULTS) {
  if (!value || typeof value.enabled !== "boolean") throw new Error("Invalid effects switch.");
  const clean = {enabled: value.enabled};
  for (const key of Object.keys(EFFECT_LABELS)) {
    if (!Number.isFinite(value[key]) || value[key] < 0 || value[key] > 100) throw new Error("Invalid effect level.");
    clean[key] = value[key];
  }
  return clean;
}

export function addEffects(audio, {now = Date.now} = {}) {
  if (audio.effects) return audio.effects;
  const ctx = audio.context;
  let graph, room, bpm = 120, settings = {...EFFECT_DEFAULTS}, ducks = 0;
  const recent = [], repeats = [];
  function reset() {
    // Detach the entire old graph, including feedback and convolver tails.
    if (graph) for (const node of graph.nodes) node.disconnect();
    graph = null; recent.length = repeats.length = 0;
  }
  function create() {
    const nodes = [];
    const node = method => { const n = ctx[method](); nodes.push(n); return n; };
    const drums = node("createGain"), duck = node("createGain"), low = node("createGain"), wet = node("createGain");
    const output = node("createGain"), filter = node("createBiquadFilter");
    const delay = ctx.createDelay(2); nodes.push(delay);
    const feedback = node("createGain"), damp = node("createBiquadFilter"), delaySend = node("createGain");
    const reverb = node("createConvolver"), reverbSend = node("createGain");
    filter.type = damp.type = "lowpass"; damp.frequency.value = 2500; feedback.gain.value = .28;
    if (!room) {
      const length = Math.floor(ctx.sampleRate * 2.8);
      room = ctx.createBuffer(2, length, ctx.sampleRate);
      let seed = 20261123;
      for (let channel = 0; channel < 2; channel++) {
        const data = room.getChannelData(channel);
        for (let i = 0; i < length; i++) {
          seed = (1664525 * seed + 1013904223) >>> 0;
          data[i] = (seed / 4294967296 * 2 - 1) * Math.exp(-3.2 * i / length) * Math.min(1, i / 400);
        }
      }
    }
    reverb.buffer = room;
    drums.connect(output); duck.connect(output); low.connect(duck);
    wet.connect(filter); filter.connect(duck);
    filter.connect(delaySend); delaySend.connect(delay); delay.connect(damp); damp.connect(feedback); feedback.connect(delay); delay.connect(duck);
    filter.connect(reverbSend); reverbSend.connect(reverb); reverb.connect(duck);
    output.connect(audio.master);
    graph = {nodes, drums, duck, low, wet, output, filter, delay, delaySend, reverbSend};
    tune(true);
  }
  function tune(initial = false) {
    if (!graph) return;
    const target = filterTarget({recent: recent.length, repeats: repeats.length});
    const amount = settings.movement / 100;
    const set = (param, value, time = .05) => initial ? param.setValueAtTime(value, ctx.currentTime) : param.setTargetAtTime(value, ctx.currentTime, time);
    set(graph.filter.frequency, 20000 * (1 - amount) + target.cutoff * amount, 1.5);
    set(graph.filter.Q, .7 + (target.q - .7) * amount, 1.5);
    set(graph.delay.delayTime, delaySeconds(bpm));
    set(graph.delaySend.gain, settings.delay / 100 * .5);
    set(graph.reverbSend.gain, settings.reverb / 100 * .5);
  }
  const api = {
    configure(value) {
      const next = validateEffects(value);
      if (settings.enabled !== next.enabled) reset();
      settings = next; tune();
    },
    input(sound, bus, when, level) {
      if (!settings.enabled) return audio.master;
      if (!graph) create();
      if (sound === "kick" && level > 0) {
        const gain = graph.duck.gain;
        // Replace future ducking at this beat, including overlapping kicks.
        gain.cancelScheduledValues(when); gain.setValueAtTime(1, when);
        gain.linearRampToValueAtTime(1 - settings.duck / 100 * .65, when + .012);
        gain.linearRampToValueAtTime(1, when + .19); ducks++;
      }
      return graph[routeFor(sound, bus)];
    },
    action(name) { recent.push(now()); if (name === "repeat") repeats.push(now()); },
    steer(tempo) {
      if (Number.isFinite(tempo) && tempo >= 60 && tempo <= 180) bpm = tempo;
      for (const list of [recent, repeats]) {
        while (list.length && now() - list[0] > ACTIVITY_MS) list.shift();
        if (list.length > 256) list.splice(0, list.length - 256);
      }
      tune();
    },
    stop: reset,
    release(seconds) {
      if (!graph) return;
      const gain = graph.output.gain, at = ctx.currentTime;
      gain.cancelScheduledValues(at); gain.setValueAtTime(1, at); gain.linearRampToValueAtTime(0, at + seconds);
    },
    state: () => ({enabled: settings.enabled, ducks, connected: Boolean(graph), settings: {...settings}})
  };
  audio.effects = api;
  return api;
}
