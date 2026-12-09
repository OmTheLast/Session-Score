import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {join} from "node:path";
import {existsSync} from "node:fs";
import {MOODS} from "./jam-moods.js";

export function validRequest(value) {
  return value && (value.warm === true ||
    (typeof value.id === "string" && /^[a-f0-9-]{36}$/i.test(value.id) &&
     Number.isSafeInteger(value.seq) && value.seq >= 0 && MOODS.includes(value.mood) &&
     Number.isFinite(value.bpm) && value.bpm >= 60 && value.bpm <= 180 &&
     Number.isInteger(value.bar) && value.bar >= 0 && value.bar < 4));
}

// Bound both the work queue and the time GPU memory stays allocated after playback.
export class JamWorker {
  constructor(runtime, scripts) {
    this.python = join(runtime, "venv/bin/python");
    this.models = join(runtime, "models");
    this.script = join(scripts, "worker.py");
    this.queue = [];
  }
  available() {
    return existsSync(this.python) && existsSync(join(this.models,"magenta-rt-v3/models/mrt2_small/mrt2_small.mlxfn"));
  }
  start() {
    const child = this.child = spawn(this.python, ["-I", "-B", "-u", this.script], {
      env: {...process.env, MAGENTA_HOME:this.models}, stdio:["pipe","pipe","ignore"]
    });
    const lost = () => { if (child === this.child) this.close(); };
    child.on("error",lost); child.on("exit",lost); child.stdin.on("error",lost);
    createInterface({input:child.stdout}).on("line", line => {
      if (child !== this.child) return;
      const job = this.queue.shift();
      if (!job) return lost();
      clearTimeout(job.timeout);
      if (job.warm && line === "ready") job.resolve(null);
      else if (!job.warm && line.length === 102400) job.resolve(Buffer.from(line,"base64"));
      else job.reject(new Error("Invalid Agent Jam response"));
      if (!this.queue.length) this.idle = setTimeout(()=>this.close(), 30000);
    });
  }
  request(data) {
    if (!validRequest(data) || this.queue.length >= 2 || !this.available()) {
      return Promise.reject(new Error("Agent Jam unavailable"));
    }
    clearTimeout(this.idle);
    if (!this.child) this.start();
    const {id,seq,mood,bpm,bar} = data;
    return new Promise((resolve,reject) => {
      this.queue.push({resolve,reject,warm:data.warm,timeout:setTimeout(()=>this.close(),30000)});
      this.child.stdin.write(JSON.stringify(data.warm ? {warm:true} : {id,seq,mood,bpm,bar})+"\n");
    });
  }
  close() {
    clearTimeout(this.idle);
    const child = this.child;
    this.child = null;
    child?.kill();
    for (const job of this.queue.splice(0)) {
      clearTimeout(job.timeout);
      job.reject(new Error("Agent Jam stopped"));
    }
  }
}
