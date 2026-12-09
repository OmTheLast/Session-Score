"""Measure the real Codex reader and GPU player in a private, muted browser."""
import base64, concurrent.futures, json, subprocess, threading, time
from playwright.sync_api import sync_playwright
from model import Composer, OUT, ROOT, sf
import numpy as np

pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
composer = pool.submit(Composer).result()
owner = None
audio = []
def generate(run, seq, mood):
    global owner
    if run != owner:
        assert seq == 0
        owner = run
        composer.reset()
    pcm = composer.chunk(mood, True)
    audio.append(pcm)
    return base64.b64encode((np.clip(pcm,-1,1)*32767).astype("<i2").tobytes()).decode()

latest = {}
events = []
def reader(proc):
    for line in proc.stdout:
        snap = json.loads(line)
        latest.update(snap)
        events.extend(snap["actions"])

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome",args=["--autoplay-policy=no-user-gesture-required","--mute-audio"])
    page = browser.new_page()
    allowed = {"/"+name:(ROOT/"dashboard"/name).read_text() for name in
               ("audio.js","dark-track.js","model.js","effects.js","phrases.js","live-session.js")}
    def route(r):
        name=r.request.url.split("127.0.0.1")[-1]
        if name=="/":r.fulfill(content_type="text/html",body="<title>Agent Jam test</title>")
        elif name in allowed:r.fulfill(content_type="text/javascript",body=allowed[name])
        else:r.abort()
    page.route("**/*",route)
    page.goto("http://127.0.0.1/")
    def block(run,seq,mood):
        return pool.submit(generate,run,seq,mood).result()
    page.expose_function("block",block)
    page.add_script_tag(content=(ROOT/"experiments/agent-jam/player.js").read_text().replace("export class","window.JamPlayer = class"))
    page.evaluate("""async ()=>{
        const ctx=window.ctx=new AudioContext();await ctx.resume();
        const meter=window.meter=ctx.createAnalyser();meter.fftSize=1024;meter.connect(ctx.destination);
        window.peak=()=>{const a=new Float32Array(1024);meter.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))};
        const {AudioEngine}=await import('/audio.js'), {DarkTrack}=await import('/dark-track.js');
        const {preset}=await import('/model.js'), {addEffects}=await import('/effects.js');
        const config=preset("electronic"),audio=new AudioEngine();
        audio.context=ctx;audio.master=ctx.createGain();audio.master.gain.value=.42;
        const mixed=window.mixed=ctx.createAnalyser();mixed.fftSize=1024;mixed.connect(ctx.destination);
        audio.master.connect(mixed);const fx=addEffects(audio);fx.steer(120);
        const track=new DarkTrack(audio,()=>config);window.offsets=[];
        window.startBacking=at=>{track.start();offsets.push(Math.round((track.at-.125-at)*1000))};
        window.endBacking=()=>{track.stop();audio.stop()};
        window.mixedPeak=()=>{const a=new Float32Array(1024);mixed.getFloatTimeDomainData(a);return Math.max(...a.map(Math.abs))};
        let previous;window.cues=[];
        window.receive=s=>{
          player.sync(s);
          if(s.state!=='working'){endBacking();return;}
          if (s.observedAt!==previous) {
            for(const action of s.actions){track.event(action);fx.action(action);}
            if(s.actions.length)cues.push({time:ctx.currentTime,actions:s.actions,mood:s.mood});
            previous=s.observedAt;
          }
          fx.steer(120);
        };
        meter.disconnect();meter.connect(mixed);
        const capture=ctx.createMediaStreamDestination();mixed.connect(capture);
        const recorder=new MediaRecorder(capture.stream), chunks=[];
        recorder.ondataavailable=e=>chunks.push(e.data);
        recorder.start();
        window.finishRecording=()=>new Promise(resolve=>{
          recorder.onstop=async()=>{
            const bytes=new Uint8Array(await new Blob(chunks).arrayBuffer());
            let str="";
            for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));
            resolve(btoa(str));
          };
          recorder.stop();
        });
        window.player = new JamPlayer(ctx,meter,async(id,seq,mood,signal)=>{
          const b64=await block(id,seq,mood);
          return Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer;
        },at=>window.startBacking(at));
        window.sync=(state,endReason)=>player.sync({state,endReason,mood:"editing",observedAt:Date.now()});
    }""")
    proc = subprocess.Popen(["node","experiments/agent-jam/feed.mjs"],cwd=ROOT,stdout=subprocess.PIPE,text=True)
    threading.Thread(target=reader,args=(proc,),daemon=True).start()
    try:
        start = time.monotonic()
        levels = []
        while time.monotonic()-start < 60:
            if latest:
                levels.append(page.evaluate("(s)=>{receive(s);return [peak(),mixedPeak()]}",latest.copy()))
            page.wait_for_timeout(90)
        result = page.evaluate("()=>{player.stop();endBacking();window.startBacking=()=>{};return {...player.stats,offsets,cues}}")
        (OUT/"live-mix.webm").write_bytes(base64.b64decode(page.evaluate("()=>finishRecording()")))
        result.update(peak=max(x[0] for x in levels),mixedPeak=max(x[1] for x in levels),actions=events.copy(),duration=time.monotonic()-start)
        print("Live:",result,flush=True)
        (OUT/"live.json").write_text(json.dumps(result,indent=2))
        if audio: sf.write(OUT/"live.wav",np.concatenate(audio),48000)
    finally:
        proc.terminate();proc.wait(timeout=5)
    # Controlled lifecycle transitions use the same model and player after live capture.
    checks={}
    for state,reason,wait in [("idle","completed",500),("idle","cancelled",90),("unknown",None,90)]:
        page.evaluate("()=>{player.stop();sync('working')}")
        page.wait_for_function("()=>peak()>.0001",timeout=5000)
        page.evaluate("([s,r])=>sync(s,r)",[state,reason])
        page.wait_for_timeout(wait)
        checks[reason or state]=page.evaluate("()=>peak()")
    page.evaluate("()=>{sync('working');player.stop();sync('working')}")
    page.wait_for_function("()=>peak()>.0001",timeout=5000)
    page.wait_for_timeout(2400)
    checks["stale"]=page.evaluate("()=>peak()")
    checks["restartDiscarded"]=page.evaluate("()=>player.stats.discarded")
    checks["maxAhead"]=page.evaluate("()=>player.stats.maxAhead")
    print("Lifecycle:",checks,flush=True)
    (OUT/"lifecycle.json").write_text(json.dumps(checks,indent=2))
    assert all(checks[k]<1e-5 for k in ("completed","cancelled","unknown","stale"))
    assert checks["maxAhead"]<=.801 and checks["restartDiscarded"]>0
    assert result["mixedPeak"]>0 and result["offsets"] and max(map(abs,result["offsets"]))<=10
    assert result["blocks"]>0 and result["peak"]>0 and "error" not in result
    browser.close()
pool.shutdown()
