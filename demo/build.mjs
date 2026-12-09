// Publish each demo engine revision at its own URLs. Cached HTML cannot mix old
// and new modules. Keep previous revisions while visitors may still cache them.
import {readFile, writeFile, mkdir} from "node:fs/promises";
import {createHash} from "node:crypto";
const root = new URL("../", import.meta.url);
const files = new Map();
for (const file of ["audio.js", "dark-track.js", "model.js", "phrases.js", "effects.js"]) {
  files.set(file, await readFile(new URL("dashboard/" + file, root), "utf8"));
}
files.set("player.js", (await readFile(new URL("demo/player.js", root), "utf8")).replaceAll('"../dashboard/', '"./'));
files.set("seed/session.json", await readFile(new URL("demo/seed/session.json", root), "utf8"));
const version = createHash("sha256").update(JSON.stringify([...files])).update(await readFile(new URL(import.meta.url))).digest("hex").slice(0, 16);
const path = `demo/assets/${version}/`;
await mkdir(new URL(path + "seed/", root), {recursive: true});
for (const [file, contents] of files) await writeFile(new URL(path + file, root), contents);
const index = new URL("demo/index.html", root);
await writeFile(index, (await readFile(index, "utf8")).replace(/src="\.\/(?:assets\/[a-f0-9]+\/)?player\.js"/, `src="./assets/${version}/player.js"`));
await writeFile(index, (await readFile(index, "utf8")).replace(/href="\.\/explorer\.html(?:\?v=[a-f0-9]+)?"/g, `href="./explorer.html?v=${version}"`));
const explorer = new URL("demo/explorer.html", root);
await writeFile(explorer, (await readFile(explorer, "utf8")).replace(/href="\.\/(?:\?v=[a-f0-9]+)?"/g, `href="./?v=${version}"`));
console.log(`Demo runtime: ${version}`);
