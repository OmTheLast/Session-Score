#!/usr/bin/env node
import {readFileSync} from "node:fs";

const args = process.argv.slice(2);
const help = `Usage: session-score [--agents | setup-jam | --version | --help]

Start the local dashboard and open the printed address in your browser.
Turn on Link all Codex, then send a prompt in Codex. Press Ctrl+C to stop.

  --agents    Follow the local Turbella feed instead of Codex logs
  setup-jam   Install the optional Agent Jam model (Apple silicon, uv, about 3 GB)
  --version   Print the installed version
  --help      Show this help

Set PORT to choose a port (default 8787).`;

if (args.length > 1 || (args.length && !["--help", "-h", "--version", "-v", "--agents", "setup-jam"].includes(args[0]))) {
  console.error(help);
  process.exitCode = 1;
} else if (["-h", "--help"].includes(args[0])) {
  console.log(help);
} else if (["-v", "--version"].includes(args[0])) {
  console.log(JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version);
} else if (args[0] === "setup-jam") {
  await import("../jam/setup.mjs");
} else {
  if (args[0] === "--agents") process.env.SESSION_SCORE_SOURCE = "turbella";
  await import("../dashboard/server.mjs");
}
