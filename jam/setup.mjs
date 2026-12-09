// Use the same optional installation for the desktop app and local dashboard.
import {execFileSync} from "node:child_process";
import {homedir} from "node:os";
import {join} from "node:path";
import {mkdirSync,existsSync} from "node:fs";
if (process.platform !== "darwin" || process.arch !== "arm64") throw Error("Agent Jam requires Apple silicon.");
const runtime = join(homedir(),"Library/Application Support/Session Score/Agent Jam");
const experiment = join(import.meta.dirname,"../.local/jam");
const venv = join(runtime,"venv"), models = join(runtime,"models");
mkdirSync(runtime,{recursive:true});
function run(command,args) {
  execFileSync(command,args,{stdio:"inherit",env:{...process.env,MAGENTA_HOME:models}});
}
const exported = "magenta-rt-v3/models/mrt2_small/mrt2_small.mlxfn";
// Reuse this Mac's existing experiment files without downloading a second copy.
if (!existsSync(models) && existsSync(join(experiment,"models",exported))) {
  run("/bin/cp",["-cR",join(experiment,"models"),models]);
}
if (!existsSync(join(venv,"bin/python"))) run("uv",["venv","--python","3.12",venv]);
run("uv",["pip","install","--python",join(venv,"bin/python"),"magenta-rt[mlx]==3.0.0"]);
if (!existsSync(join(models,exported)) || !existsSync(join(models,"magenta-rt-v3/resources/musiccoca/text_encoder.tflite"))) {
  run(join(venv,"bin/mrt"),["models","init"]);
  run(join(venv,"bin/mrt"),["models","download","mrt2_small"]);
}
run(join(venv,"bin/python"),["-I","-c","from magenta_rt.mlx.system import MagentaRTSystemStdMlxfn as Model; Model(size='mrt2_small').embed_style('soft piano')"]);
console.log("Agent Jam is ready. Reopen Session Score and turn on Agent Jam.");
