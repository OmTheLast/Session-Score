import {SessionGroup} from "../../dashboard/codex-feed.mjs";
import {SessionClassifiers} from "../../dashboard/model.js";
import {moodFor} from "./moods.js";
import {setTimeout as sleep} from "node:timers/promises";
const group = new SessionGroup(), classifier = new SessionClassifiers();
let recent = [];
while (true) {
  try {
    const {state, endReason, activeSessions, events} = await group.read();
    const now = Date.now();
    classifier.retain(new Set(activeSessions));
    recent = recent.filter(a => now - a.t < 8000 && activeSessions.includes(a.session));
    const actions = [];
    for (const ev of events) {
      if (state !== "working" || !activeSessions.includes(ev.session) || now-ev.ts > 2000) continue;
      const kind = classifier.classify(ev);
      if (kind) { recent.push({kind,t:now,session:ev.session}); actions.push(kind); }
    }
    // Only classified actions and aggregate lifecycle cross this boundary.
    console.log(JSON.stringify({state,endReason,actions,mood:moodFor(recent,now),observedAt:now}));
  } catch { console.log(JSON.stringify({state:"unknown",actions:[],observedAt:Date.now()})); }
  await sleep(250);
}
