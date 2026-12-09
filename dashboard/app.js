import {BASS_MELODIES, BASS_MODES, actionInventory} from "./phrases.js";
import {ACTIONS, SOUNDS, PATTERNS, PARTS, VARIATIONS, MIXER, SessionClassifiers, preset, validateConfig} from "./model.js";
import {AudioEngine} from "./audio.js";
import {DarkTrack} from "./dark-track.js";
import {GuidedJam} from "./jam.js";
import {LiveSession} from "./live-session.js";
import {addEffects, EFFECT_LABELS} from "./effects.js";

const $ = id => document.getElementById(id);
const desktop = window.sessionScore;
// The dashboard follows Codex session logs by default. With the Turbella source
// (?source=turbella, or SESSION_SCORE_SOURCE=turbella on the server) it follows every
// agent Turbella sees, so the wording says "agent" instead of "Codex".
let savedSource;
try { savedSource = localStorage.getItem("session-score-source"); } catch {}
const requestedSource = new URLSearchParams(location.search).get("source") || savedSource;
const sourceParam = ["codex", "turbella"].includes(requestedSource) ? requestedSource : desktop ? "codex" : null;
const sourceQuery = sourceParam ? "&source=" + encodeURIComponent(sourceParam) : "";
let anyAgent = false;
const WORDING = [["Link all Codex", "Link all agents"], ["Codex works", "an agent works"], ["Codex cancelled", "An agent cancelled"],
  ["any Codex session", "any agent session"], ["Codex independently", "the agents independently"], ["Codex sessions", "agent sessions"],
  ["Codex session", "agent session"], ["in Codex", "in your agent"], ["Codex reader", "agent reader"], ["Codex state", "agent state"],
  ["Codex records", "agent records"], ["stop Codex", "stop your agents"], ["Codex", "your agent"]];
const c = text => anyAgent ? WORDING.reduce((out, [from, to]) => out.replaceAll(from, to), text) : text;
function useAnyAgent() {
  if (anyAgent) return;
  anyAgent = true;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!node.parentElement.closest("#activity-source, #source-help") && node.nodeValue.includes("Codex")) node.nodeValue = c(node.nodeValue);
}
if (desktop) document.querySelector(".topbar").append($("codex-link").closest("label"));
const audio = new AudioEngine();
const classifier = new SessionClassifiers();
let configs = Object.fromEntries(["classical", "electronic", "hyperpop"].map(name => [name, preset(name)]));
let selected = "electronic";
let storageAvailable = true;
try {
  const saved = JSON.parse(localStorage.getItem("session-score-studio") || "null");
  if (saved) {
    const restored = Object.fromEntries(Object.keys(configs).map(name => [name, validateConfig(saved.configs[name])]));
    configs = restored;
    if (Object.hasOwn(configs, saved.selected)) selected = saved.selected;
    localStorage.setItem("session-score-studio", JSON.stringify({selected, configs}));
  }
} catch { storageAvailable = false; }
const config = () => configs[selected];
const track = new DarkTrack(audio, config);
// Reverb, delay, an activity filter and a kick duck, added once audio starts.
let effects = null;
setInterval(() => effects?.steer(config().bpm), 300);
function syncEffects() { effects?.configure(config().effects); effects?.steer(config().bpm); }
let stream = null;

let mode = "idle";
let run = 0;
let toastTimer;

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $("toast").classList.remove("show"), 3800);
}
function save() {
  renderInventory();
  try {
    localStorage.setItem("session-score-studio", JSON.stringify({selected, configs}));
    storageAvailable = true;
    $("save-status").textContent = "Saved on this device";
  } catch {
    storageAvailable = false;
    $("save-status").textContent = "Settings aren’t saved";
    toast("Browser storage is unavailable. Export settings to keep your changes.");
  }
}
function log(action, source) {
  const list = $("activity");
  list.querySelector(".empty-activity")?.remove();
  const item = document.createElement("li");
  const label = document.createElement("span");
  label.textContent = ACTIONS.find(([id]) => id === action)?.[1] || action;
  const stamp = document.createElement("time");
  stamp.textContent = source;
  item.append(label, stamp);
  list.prepend(item);
  while (list.children.length > 6) list.lastChild.remove();
}
const jamSwitch = $("jam-enable"), jamLevel = $("jam-level");
let jamAvailable = false, jamError = false;
jamSwitch.disabled = true;
async function requestJam(data,signal) {
  if (desktop) return desktop.jam(data);
  const res = await fetch("/api/jam",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal});
  if (!res.ok) throw Error("Agent Jam unavailable");
  return res.arrayBuffer();
}
function jamStatus(message,failed=false) {
  $("jam-status").textContent = message;
  if (failed) { jamError = true; jamSwitch.checked = false; saveJam(); }
}
const jam = new GuidedJam(audio,track,requestJam,jamStatus);
function saveJam() {
  try { localStorage.setItem("session-score-jam",JSON.stringify({enabled:jamSwitch.checked,level:jam.level})); } catch {}
}
function syncJam() {
  if (!jamAvailable) return;
  jam.sync(live,jamSwitch.checked);
  if (jamError) return;
  if (!jamSwitch.checked) jamStatus("Off · your regular mix plays on its own.");
  else if (!live.connected) jamStatus("Ready · link your sessions to hear Agent Jam.");
  else if (!live.wasAudible) jamStatus("Waiting for live activity · silent");
}
jamSwitch.onchange = ()=>{ jamError = false; saveJam(); syncJam(); };
jamLevel.oninput = ()=>{
  $("jam-value").textContent = jamLevel.value+"%";
  jam.setLevel(Number(jamLevel.value)); saveJam();
};
async function loadJam() {
  try {
    jamAvailable = desktop ? await desktop.jamAvailable() : (await (await fetch("/api/jam")).json()).available;
  } catch {}
  if (!jamAvailable) {
    jamLevel.disabled = true;
    jamStatus("Optional model missing. Run npm run setup:jam from the Session Score checkout, then reopen the app.");
    return;
  }
  jamSwitch.disabled = false;
  try {
    const saved = JSON.parse(localStorage.getItem("session-score-jam"));
    jamSwitch.checked = saved?.enabled === true;
    if (Number.isFinite(saved?.level)) jamLevel.value = saved.level;
  } catch {}
  jamLevel.oninput(); syncJam();
}
const live = new LiveSession({audio, track, onState: ({state, audible, reason, audioBlocked, activeCount, uncertainCount, releasing}) => {
  syncJam();
  $("connection-dot").classList.toggle("connected", state !== "unknown");
  $("enable-audio").hidden = !audioBlocked;
  const working = c(`${activeCount} Codex session${activeCount === 1 ? "" : "s"} working`);
  const descriptions = {
    working: audible ? (config().master === 0 ? working + " · master volume is zero" : working + " · bass melody + live actions") : working + " · click Enable audio",
    idle: releasing ? c("All Codex sessions finished · fading out") : c("All Codex sessions idle · waiting for work"),
    cancelled: c("Codex cancelled · sound stopped"),
    unknown: reason || c("Waiting for verified Codex state · silent")
  };
  $("link-state").textContent = descriptions[state] || descriptions.unknown;
  $("transport-label").textContent = descriptions[state] || descriptions.unknown;
  $("transport-detail").textContent = c("All local Codex sessions · one shared bass melody") + (uncertainCount ? ` · ${uncertainCount} unverified` : "");
  $("activity-mode").textContent = state.toUpperCase();
  const visibleSession = state === "working" ? live.session : "";
  if (visualSession !== visibleSession) showVisualizer(visibleSession);
}});
let visualSession = "";
setInterval(() => live.check(), 300);
function showAction(action, session = "local") {
  if (!action) return;
  audio.volume(config().master);
  jam.action(action,session);
  effects?.action(action);
  track.event(action, session);
  log(action, session.slice(0,8));
  updateParts();
  const row = document.querySelector(`tr[data-action="${action}"]`);
  row?.classList.add("triggered");
  setTimeout(() => row?.classList.remove("triggered"), 350);
}
function labelMode(value) {
  mode = value;
  $("activity-mode").textContent = value.toUpperCase();
  $("codex-link").checked = value === "live";
  $("link-state").textContent = value === "live" ? c("Checking all local Codex sessions…") : "OFF · audio disconnected";
  $("connection-dot").classList.remove("connected");
  $("transport-label").textContent = value === "live" ? c("Checking Codex state") : "Audio disconnected";
  $("transport-detail").textContent = c("Bass melody while Codex works · real actions add layers");
}
async function showVisualizer(session = "") {
  visualSession = session;
  const frame = $("turbella-view");
  const open = $("visualizer-open");
  frame.hidden = !session;
  open.hidden = !session;
  $("visualizer-empty").hidden = Boolean(session);
  if (session) {
    if (desktop) {
      const url = await desktop.visualizer().catch(() => null);
      if (visualSession !== session) return;
      if (!url) {
        frame.hidden = open.hidden = true;
        $("visualizer-empty").textContent = c("Turbella is unavailable. Music follows Codex independently.");
        $("visualizer-empty").hidden = false;
        return;
      }
      frame.src = url + "?overlay=1";
      open.href = url;
    } else {
      const path = "/api/visualizer?session=" + encodeURIComponent(session);
      frame.src = path;
      open.href = path + "&full=1";
    }
    $("visualizer-label").textContent = "All Turbella sessions";
  } else {
    $("visualizer-empty").textContent = c("Turbella visuals appear while any Codex session works.");
    frame.removeAttribute("src");
    open.removeAttribute("href");
    $("visualizer-label").textContent = "All-session visuals";
  }
}
function stop() {
  run++;
  live.disconnect(); syncJam();
  $("enable-audio").hidden = true;
  stream?.close();
  stream = null;
  showVisualizer();
  classifier.reset();
  track.stop();
  audio.stop();
  if (mode === "live") $("connection-status").textContent = "Disconnected. Your settings are ready.";
  labelMode("idle");
  updateParts();
}
async function ready() {
  try {
    await audio.ready();
    effects ??= addEffects(audio);
    syncEffects();
    audio.volume(config().master);
    audio.context.onstatechange = () => { if (live.connected) live.sync(); };
    return true;
  } catch {
    toast("Audio could not start. Check your browser’s audio permission and try again.");
    return false;
  }
}
function options(values, chosen) {
  return Object.entries(values).map(([value,label]) => {
    const option = document.createElement("option");
    option.value = value; option.textContent = label; option.selected = value === chosen;
    return option;
  });
}
function updateParts() {
  const bass = track.bassStatus();
  const chosen = BASS_MELODIES.find(p=>p.id===config().engine.bassMelody);
  $("bass-status").textContent = bass
    ? `Playing: ${bass.melody.name}` + (bass.pending ? ` · ${chosen.name} / ${BASS_MODES[config().engine.bassMode]} queued for the next four-bar phrase` : config().engine.bassMode === "cycle" ? " · rotates after four bars" : " · held melody")
    : `Ready: ${chosen.name} · ${BASS_MODES[config().engine.bassMode]} · silent until verified work`;
  const parts = track.summary();
  $("parts-status").textContent = parts.length ? parts.map(p => {
    const action = ACTIONS.find(([id]) => id === p.action)?.[1] || p.action;
    return `${p.label} · ${action} · ${p.sessions} session${p.sessions === 1 ? "" : "s"} · ${p.waiting ? "starts next bar" : `${p.barsLeft} bar${p.barsLeft === 1 ? "" : "s"} left`}`;
  }).join(" / ") : live.state === "working" ? "Bass melody active · waiting for fresh actions to add parts" : c("Parts follow live activity across all Codex sessions");
}
function renderInventory() {
  $("action-inventory").replaceChildren();
  for (const item of actionInventory(config(),ACTIONS,PARTS)) {
    const row = document.createElement("tr");
    const label = document.createElement("td");
    const strong = document.createElement("strong"); strong.textContent = item.label;
    const role = document.createElement("small"); role.textContent = item.role;
    label.append(strong,role); row.append(label);
    const mode = document.createElement("td"); mode.textContent = `${VARIATIONS[item.mode]}${item.enabled ? "" : " · muted"}`; row.append(mode);
    item.variants.forEach((description,index)=>{
      const cell = document.createElement("td"); cell.textContent = description;
      cell.classList.toggle("inactive-variant", !item.enabled || index >= item.count);
      row.append(cell);
    });
    $("action-inventory").append(row);
  }
}
function renderBass() {
  $("bass-melody").replaceChildren(...options(Object.fromEntries(BASS_MELODIES.map(p=>[p.id,p.name])),config().engine.bassMelody));
  $("bass-mode").replaceChildren(...options(BASS_MODES,config().engine.bassMode));
  $("bass-inventory").replaceChildren();
  for (const melody of BASS_MELODIES) {
    const item = document.createElement("li"), title = document.createElement("strong"), description = document.createElement("span");
    title.textContent = melody.name; description.textContent = melody.description;
    item.append(title,description); $("bass-inventory").append(item);
  }
}
for (const [id,field] of [["bass-melody","bassMelody"],["bass-mode","bassMode"]]) {
  $(id).addEventListener("change",()=>{config().engine[field]=$(id).value;save();updateParts();});
}
function renderMixer() {
  $("mixer-controls").replaceChildren();
  for (const [id, title] of Object.entries({...MIXER, intensity:"Activity intensity"})) {
    const label = document.createElement("label");
    const name = document.createElement("span"); name.textContent = title;
    const input = document.createElement("input");
    const current = () => id === "intensity" ? config().engine.intensity : config().engine.mix[id];
    Object.assign(input,{type:"range",min:"0",max:"100",value:current()});
    input.setAttribute("aria-label",title);
    const output = document.createElement("output"); output.textContent = current()+"%";
    input.addEventListener("input", () => {
      const value = Number(input.value);
      if (id === "intensity") config().engine.intensity = value;
      else { config().engine.mix[id] = value; if (value === 0) audio.stopBus(id); }
      output.textContent=value+"%"; save();
    });
    label.append(name,input,output); $("mixer-controls").append(label);
  }
}
function renderEffects() {
  $("effects-enabled").checked = config().effects.enabled;
  $("effects-controls").replaceChildren();
  for (const [key, title] of Object.entries(EFFECT_LABELS)) {
    const label = document.createElement("label"), name = document.createElement("span"), input = document.createElement("input"), output = document.createElement("output");
    name.textContent = title;
    Object.assign(input, {type: "range", min: "0", max: "100", value: config().effects[key], disabled: !config().effects.enabled});
    input.setAttribute("aria-label", title); output.textContent = input.value + "%";
    input.addEventListener("input", () => { config().effects[key] = Number(input.value); output.textContent = input.value + "%"; syncEffects(); save(); });
    label.append(name, input, output); $("effects-controls").append(label);
  }
  syncEffects();
}
$("effects-enabled").addEventListener("change", () => { config().effects.enabled = $("effects-enabled").checked; renderEffects(); save(); });
function render() {
  renderEffects(); renderMixer(); renderBass(); renderInventory(); updateParts();
  for (const button of document.querySelectorAll("[data-preset]")) button.setAttribute("aria-pressed", String(button.dataset.preset === selected));
  $("tempo").value = config().bpm;
  $("master").value = config().master;
  $("master-value").textContent = config().master + "%";
  $("mappings").replaceChildren();
  for (const [id, label, description] of ACTIONS) {
    const mapping = config().mappings[id];
    const row = document.createElement("tr");
    row.dataset.action = id;
    row.classList.toggle("muted-row", !mapping.enabled);
    const name = document.createElement("td");
    const title = document.createElement("strong"); title.textContent = label;
    const detail = document.createElement("small"); detail.textContent = description;
    name.append(title, detail); row.append(name);
    if (["finish", "stopError", "failure", "permission", "denied", "think", "subagent", "notification"].includes(id)) {
      const info = document.createElement("td"); info.colSpan = 8;
      info.className = "muted";
      info.textContent = id === "finish" ? "Automatic · normal completion fades out; cancellation stops sound" : c("Not reported separately by this Codex connection");
      row.append(info); $("mappings").append(row); continue;
    }
    for (const [field, choices] of [["part", PARTS], ["sound", SOUNDS], ["pattern", PATTERNS], ["variation", VARIATIONS]]) {
      const cell = document.createElement("td");
      const select = document.createElement("select");
      select.setAttribute("aria-label", label + " " + field);
      select.append(...options(choices, mapping[field]));
      select.addEventListener("change", () => {mapping[field] = select.value; save();});
      cell.append(select); row.append(cell);
    }
    const barsCell = document.createElement("td");
    const bars = document.createElement("select");
    bars.setAttribute("aria-label",label + " phrase length");
    bars.append(...options({1:"1 bar",2:"2 bars",4:"4 bars",8:"8 bars"},String(mapping.bars)));
    bars.addEventListener("change", () => { mapping.bars=Number(bars.value);save(); });
    barsCell.append(bars); row.append(barsCell);
    const pitchCell = document.createElement("td");
    const pitch = document.createElement("input");
    Object.assign(pitch, {type: "number", min: "-12", max: "12", step: "1", value: mapping.note, className: "pitch"});
    pitch.setAttribute("aria-label", label + " pitch in semitones");
    pitch.addEventListener("change", () => {
      if (pitch.value === "" || !pitch.checkValidity()) {pitch.value = mapping.note; return;}
      mapping.note = Number(pitch.value); save();
    });
    pitchCell.append(pitch); row.append(pitchCell);
    const levelCell = document.createElement("td");
    const container = document.createElement("div"); container.className = "level-cell";
    const level = document.createElement("input");
    Object.assign(level, {type: "range", min: "0", max: "100", value: mapping.level});
    level.setAttribute("aria-label", label + " volume");
    const output = document.createElement("output"); output.textContent = mapping.level;
    level.addEventListener("input", () => {mapping.level = Number(level.value); output.textContent = level.value; save();});
    container.append(level,output); levelCell.append(container); row.append(levelCell);
    const control = document.createElement("td");
    const mute = document.createElement("button");
    mute.className = "row-mute"; mute.textContent = mapping.enabled ? "ON" : "OFF";
    mute.setAttribute("aria-label", "Mute " + label);
    mute.setAttribute("aria-pressed", String(!mapping.enabled));
    mute.addEventListener("click", () => {
      mapping.enabled = !mapping.enabled;
      row.classList.toggle("muted-row", !mapping.enabled);
      mute.textContent = mapping.enabled ? "ON" : "OFF";
      mute.setAttribute("aria-pressed", String(!mapping.enabled));
      save();
    });
    control.append(mute); row.append(control);
    $("mappings").append(row);
  }
}
document.querySelectorAll("[data-preset]").forEach(button => button.addEventListener("click", () => {
  selected = button.dataset.preset; save(); render(); audio.volume(config().master);
  track.stop(); audio.stop(); if (live.connected) live.sync();
}));
$("tempo").addEventListener("change", () => {
  const input = $("tempo");
  if (!input.value || !input.checkValidity()) {input.value = config().bpm; return;}
  config().bpm = Number(input.value); save();
});
$("master").addEventListener("input", () => {
  config().master = Number($("master").value);
  $("master-value").textContent = config().master + "%";
  audio.volume(config().master); save();
});
$("stop").addEventListener("click", stop);
$("reset").addEventListener("click", () => {
  if (!confirm("Reset this preset’s sounds and levels to its starting settings?")) return;
  configs[selected] = preset(selected); render(); save(); audio.volume(config().master); toast("Sound settings reset.");
});
$("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(config(), null, 2)], {type: "application/json"}));
  const a = document.createElement("a"); a.href = url; a.download = `session-score-${selected}.json`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); toast("Preset exported.");
});
$("import").addEventListener("click", () => $("import-file").click());
$("import-file").addEventListener("change", async event => {
  const file = event.target.files[0];
  try {
    if (!file) return;
    if (file.size > 100000) throw new Error("Choose a Session Score JSON file under 100 KB.");
    const imported = validateConfig(JSON.parse(await file.text()));
    selected = imported.preset; configs[selected] = imported;
    track.stop(); audio.stop(); if (live.connected) live.sync();
    render(); save(); audio.volume(config().master); toast("Settings imported into " + selected + ".");
  } catch(error) {toast(error.message || "Could not read that preset.");}
  finally {event.target.value = "";}
});
async function refresh() {
  const button = $("refresh"); button.disabled = true;
  try {
    let available = false;
    if (desktop) available = await desktop.available(sourceParam);
    else {
      const response = await fetch("/api/status" + sourceQuery.replace("&", "?"));
      available = response.ok;
      const status = await response.json();
      if (available && status.source === "turbella") { useAnyAgent(); $("activity-source").value = "turbella"; }
      if (!available) throw new Error(status.error || "Activity source unavailable.");
    }
    if (!available) throw new Error(anyAgent ? "Turbella is unavailable. Start Turbella, then refresh." : "Cannot read local Codex sessions. Start a session in Codex, then refresh.");
    if (mode !== "live") $("connection-status").textContent = c("Ready to follow all local Codex sessions. New sessions join automatically.");
  } catch(error) {
    if (mode !== "live") $("connection-status").textContent = error.message;
  } finally {button.disabled = false;}
}
$("refresh").addEventListener("click", refresh);
$("codex-link").addEventListener("change", async () => {
  if (!$("codex-link").checked) {stop(); return;}
  stop();
  const token = run;
  $("codex-link").checked = true;
  $("link-state").textContent = "Connecting…";
  // Resume browser audio directly from the user's switch gesture.
  const audioReady = await ready();
  if (token !== run) return;
  if (!audioReady) { stop(); return; }
  const session = "all";
  classifier.reset();
  labelMode("live");
  live.connect(session);
  $("connection-status").textContent = c("Following all local Codex sessions. New sessions join automatically.");
  function receiveState(snapshot) {
    if (token !== run) return;
    try {
      const previous = live.state;
      $("connection-status").textContent = c("Following all local Codex sessions. New sessions join automatically.");
      const accepted = live.receive(snapshot);
      if (accepted) {
        classifier.retain(live.activeSessions); track.retainSessions(live.activeSessions); updateParts();
      }
      if (accepted && previous !== snapshot.state) {
        classifier.reset();
        if (["idle", "cancelled"].includes(snapshot.state)) log("finish", snapshot.state.toUpperCase());
      }
    } catch { live.interrupted(); }
  }
  function receiveAction(event) {
    if (token !== run) return;
    try {
      if (live.action(event)) showAction(classifier.classify(event), event.session);
    } catch { toast("An unreadable event was skipped."); }
  }
  function interrupted() {
    if (token !== run) return;
    classifier.reset(); live.interrupted();
    $("connection-status").textContent = c("Connection interrupted. Retrying the local Codex reader…");
  }
  if (desktop) {
    let closed = false;
    let timer;
    stream = {close() {
      closed = true;
      clearTimeout(timer);
      void desktop.unlink().catch(() => {});
    }};
    async function poll() {
      try {
        const update = await desktop.read();
        if (!closed && update) {
          const {events, ...state} = update;
          receiveState(state);
          for (const event of events) receiveAction(event);
        }
      } catch { if (!closed) interrupted(); }
      if (!closed) timer = setTimeout(poll, 300);
    }
    try {
      await desktop.link(sourceParam);
      if (!closed) void poll();
    } catch {
      if (!closed) {
        stop();
        toast(c("Could not connect to the Codex reader. Turn on Link all Codex to try again."));
      }
    }
  } else {
    stream = new EventSource("/api/events?session=" + encodeURIComponent(session) + sourceQuery);
    stream.addEventListener("state", message => {
      try { receiveState(JSON.parse(message.data)); } catch { interrupted(); }
    });
    stream.addEventListener("action", message => {
      try { receiveAction(JSON.parse(message.data)); } catch { toast("An unreadable event was skipped."); }
    });
    stream.onerror = interrupted;
  }
});
$("enable-audio").addEventListener("click", async () => {
  if (await ready() && live.connected) live.sync();
});
const canvas = $("meter"), painter = canvas.getContext("2d"), bins = new Uint8Array(128);
function drawMeter() {
  if (audio.analyser) audio.analyser.getByteFrequencyData(bins);
  painter.clearRect(0,0,canvas.width,canvas.height);
  for (let i = 0; i < 48; i++) {
    const height = Math.max(3, bins[i * 2] / 255 * 70);
    painter.fillStyle = height > 5 ? "#c6f16f" : "#394038";
    painter.fillRect(i*11, 78-height, 5, height);
  }
  requestAnimationFrame(drawMeter);
}
$("activity-source").value = sourceParam || "codex";
if (sourceParam === "turbella") useAnyAgent();
$("activity-source").addEventListener("change", () => {
  stop();
  const value = $("activity-source").value;
  try { localStorage.setItem("session-score-source", value); }
  catch { toast("Source selection could not be saved."); if (desktop) return; }
  if (desktop) location.reload();
  else { const url = new URL(location.href); url.searchParams.set("source", value); location.href = url.href; }
});
window.addEventListener("pagehide", stop);
render(); labelMode("idle"); refresh(); drawMeter(); void loadJam();
if (!storageAvailable) { $("save-status").textContent = "Using default settings"; toast("Saved settings could not be loaded. The defaults are ready."); }
