"""Run with uv run --with playwright python desktop/jam-smoke.py "path/to/Session Score.app"."""
import json
import os
import subprocess
import sys
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright


def append(log, kind, **payload):
    with log.open("a") as stream:
        print(json.dumps(dict(timestamp=datetime.now(timezone.utc).isoformat(),
                              type=kind, payload=payload)), file=stream)


# The visible meter reads the analyser immediately before the audio output.
METER = """() => {
    const ctx = document.querySelector('#meter').getContext('2d');
    const pixels = ctx.getImageData(0, 0, 540, 72).data;
    return pixels.some((value, i) => i % 4 === 0 && value === 198);
}"""


def check_jam(page,log,errors):
    enable=page.locator("#jam-enable")
    status=page.locator("#jam-status")
    expect(enable).to_be_enabled(timeout=12000)
    page.get_by_text("Agent Jam",exact=True).click()
    expect(enable).to_be_checked()
    page.locator("#jam-level").fill("55")
    page.reload()
    expect(enable).to_be_checked()
    expect(page.locator("#jam-level")).to_have_value("55")
    page.evaluate("""()=>{
        window.blocks=[];
        const play=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(at,...rest){
          if(this.buffer?.numberOfChannels===2 && this.buffer.length===19200){
            const samples=this.buffer.getChannelData(0);
            const record={at,lead:at-this.context.currentTime,peak:Math.max(...samples.map(Math.abs)),ended:false};
            blocks.push(record);this.addEventListener("ended",()=>record.ended=true);
          }
          return play.call(this,at,...rest);
        }
    }""")
    page.get_by_text("Link all Codex",exact=True).click()
    if log:
        expect(page.locator("#link-state")).to_contain_text("idle")
        assert not page.evaluate(METER)
        append(log,"event_msg",type="task_started",turn_id="1")
    expect(status).to_contain_text("Playing",timeout=35000)
    if log:
        append(log,"response_item",type="function_call",name="apply_patch",call_id="edit",arguments="private")
        expect(status).to_contain_text("editing",timeout=8000)
    page.wait_for_function("()=>blocks.length>=9",timeout=15000)
    metrics=page.evaluate("""()=>({count:blocks.length,peak:Math.max(...blocks.map(b=>b.peak)),lead:Math.max(...blocks.map(b=>b.lead)),gaps:blocks.filter((b,i)=>i&&b.at-blocks[i-1].at>.401).length})""")
    print("Generated audio",metrics,flush=True)
    assert metrics["peak"]>.001 and metrics["lead"]<=.401 and not metrics["gaps"]
    if log:
        page.get_by_text("Agent Jam",exact=True).click()
        expect(status).to_contain_text("Off")
        page.wait_for_function("()=>blocks.every(b=>b.ended)",timeout=1500)
        assert page.evaluate(METER),"bass should keep playing"
        page.get_by_text("Agent Jam",exact=True).click()
        expect(status).to_contain_text("Playing",timeout=10000)
        page.locator("#tempo").fill("150")
        page.locator("#tempo").press("Tab")
        expect(status).to_contain_text("150 BPM",timeout=10000)
        append(log,"event_msg",type="task_complete",turn_id="1")
        page.wait_for_function("()=>blocks.every(b=>b.ended)",timeout=2000)
        page.wait_for_function(f"()=>!({METER})()")
        append(log,"event_msg",type="task_started",turn_id="2")
        expect(status).to_contain_text("Playing",timeout=10000)
        append(log,"event_msg",type="turn_aborted",turn_id="2")
        page.wait_for_function("()=>blocks.every(b=>b.ended)",timeout=2000)
        page.wait_for_function(f"()=>!({METER})()")
    page.locator("#stop").click()
    page.wait_for_function("()=>blocks.every(b=>b.ended)",timeout=2000)
    assert not errors,errors
    print("PASS", "controlled lifecycle" if log else "real Codex",flush=True)


def check(bundle, root):
    codex = root / "codex"
    logs = codex / "sessions"
    logs.mkdir(parents=True)
    first, second = (logs / f"rollout-{uuid4()}.jsonl" for _ in range(2))
    profile = root / "profile"
    binary = bundle / "Contents/MacOS/Session Score"
    env={**os.environ,"TURBELLA_PORT":"1"}
    if "--live" not in sys.argv: env["CODEX_HOME"]=str(codex)
    child = subprocess.Popen([str(binary), "--mute-audio", "--remote-debugging-port=0", f"--user-data-dir={profile}"],
                             env=env)
    try:
        port_file = profile / "DevToolsActivePort"
        for _ in range(200):
            if child.poll() is not None:
                raise RuntimeError(f"App exited during startup ({child.returncode})")
            if port_file.exists() and port_file.stat().st_size:
                break
            time.sleep(.1)
        port = port_file.read_text().splitlines()[0]
        with sync_playwright() as pw:
            browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            context = browser.contexts[0]
            page = context.pages[0] if context.pages else context.wait_for_event("page")
            page.wait_for_url("score://studio/")
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            expect(page.locator("#connection-status")).to_contain_text("Ready to follow")
            assert page.evaluate("typeof require") == "undefined"
            assert page.evaluate("typeof process") == "undefined"
            check_jam(page,None if "--live" in sys.argv else first,errors)
    finally:
        if child.poll() is None:
            child.terminate()
        child.wait(timeout=10)


if __name__ == "__main__":
    if "--browser" in sys.argv:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(channel="chrome",args=["--mute-audio"])
            page=browser.new_page()
            errors=[]
            page.on("pageerror",lambda e:errors.append(str(e)))
            page.goto(sys.argv[1])
            check_jam(page,None,errors)
            browser.close()
        sys.exit()
    with tempfile.TemporaryDirectory(prefix="session-score-smoke-") as directory:
        check(Path(sys.argv[1]).resolve(), Path(directory))
