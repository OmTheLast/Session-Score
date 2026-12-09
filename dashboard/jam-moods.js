// Mood mapping adapted from Chirag Patnaik’s Agent Jam prototype.
const WINDOW = 8000;
export const MOODS = ["waiting", "reading", "editing", "commands", "busy", "failed", "stuck", "finished"];

// Pick a mood from the actions of the last few seconds. Pure, so it can be tested.
export function moodFor(recent, now) {
  const seen = recent.filter(a => now - a.t < WINDOW);
  const last = seen.at(-1);
  if (seen.some(a => ["failure", "denied", "stopError"].includes(a.kind))) return "failed";
  if (seen.filter(a => a.kind === "repeat").length >= 3) return "stuck";
  if (last?.kind === "finish") return "finished";
  if (seen.filter(a => now - a.t < 6000 && a.kind !== "return").length >= 6) return "busy";
  const kinds = new Set(seen.filter(a => now - a.t < 6000).map(a => a.kind));
  if (kinds.has("test")) return "busy";
  if (kinds.has("edit")) return "editing";
  if (kinds.has("read") || kinds.has("search")) return "reading";
  if (["command", "other", "subagent", "repeat"].some(k => kinds.has(k))) return "commands";
  return "waiting";
}

// True while the agent is waiting for you: a permission request with nothing after it.
export function needsYou(recent, now) {
  const last = recent.at(-1);
  return last?.kind === "permission" && now - last.t < 120000;
}
