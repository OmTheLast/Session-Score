import {test} from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {assets} from "./assets.mjs";

const root = new URL("../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root)));
const cli = fileURLToPath(new URL(pkg.bin["session-score"], root));

test("the CLI reports the package version and rejects unknown options", () => {
  const run = arg => execFileSync(process.execPath, [cli, arg], {encoding:"utf8", stdio:"pipe", timeout:5000});
  assert.equal(run("--version").trim(), pkg.version);
  assert.match(run("--help"), /--agents/);
  assert.throws(() => run("--bogus"), {status:1});
});

test("the npm package includes all dashboard assets and the optional Jam helper", () => {
  const required = [pkg.bin["session-score"], "jam/setup.mjs", "jam/composer.py", "jam/worker.py",
    ...["assets.mjs", "server.mjs", "turbella-feed.mjs", "codex-feed.mjs", "jam-worker.mjs",
      ...Array.from(assets.values(), ([name]) => name)].map(name => "dashboard/" + name)];
  for (const file of required) {
    assert.ok(pkg.files.includes(file), file);
    assert.ok(readFileSync(new URL(file, root)).length, file);
  }
});
