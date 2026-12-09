"""Render both clips over the same production Session Score arrangement."""
import base64, json, subprocess
from pathlib import Path
import numpy as np
import soundfile as sf
from playwright.sync_api import sync_playwright
from scipy.signal import butter, sosfilt
ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/".local/jam"
with sync_playwright() as pw:
    browser=pw.chromium.launch(channel="chrome")
    page=browser.new_page()
    allowed = {"/"+name:(ROOT/"dashboard"/name).read_text() for name in
               ("audio.js","dark-track.js","model.js","effects.js","phrases.js")}
    def route(r):
        name=r.request.url.split("127.0.0.1")[-1]
        if name=="/":r.fulfill(content_type="text/html",body="<title>Mix test</title>")
        elif name in allowed:r.fulfill(content_type="text/javascript",body=allowed[name])
        else:r.abort()
    page.route("**/*",route)
    page.goto("http://127.0.0.1/")
    page.evaluate("""async ()=>{
      const {AudioEngine}=await import('/audio.js'), {DarkScore}=await import('/dark-track.js');
      const {addEffects}=await import('/effects.js'),{preset}=await import('/model.js');
      const ctx=new OfflineAudioContext(2,48000*32,48000), audio=new AudioEngine();
      audio.context=ctx;audio.master=ctx.createGain();audio.master.gain.value=.4125;
      const comp=ctx.createDynamicsCompressor();comp.threshold.value=-14;comp.ratio.value=8;
      audio.master.connect(comp).connect(ctx.destination);
      const config=preset('electronic'),score=new DarkScore();
      const fx=addEffects(audio,{now:()=>ctx.currentTime*1000});
      function schedule(first){
        for(let i=first;i<first+8;i++){
          const action=({0:'read',64:'edit',128:'command',192:'test',208:'command',224:'read',240:'edit'})[i];
          if(action){score.event(action,'sample',config);fx.action(action);}
          fx.steer(120);
          for(const n of score.next(config))audio.hit(n.sound,n.note,n.level,i*.125,1,n.steps*.125-.02,n.bus,
            {attack:n.attackSteps==null?undefined:n.attackSteps*.125,release:n.releaseSteps==null?undefined:n.releaseSteps*.125});
        }
      }
      schedule(0);
      const checkpoints=Array.from({length:31},(_,i)=>ctx.suspend(i+1-.05));
      const done=ctx.startRendering();
      for(let i=0;i<31;i++){await checkpoints[i];schedule(8*(i+1));await ctx.resume();}
      window.audioBuffer=await done;
    }""")
    data=[]
    for channel in range(2):
        encoded=page.evaluate("""channel=>{
          const bytes=new Uint8Array(audioBuffer.getChannelData(channel).buffer);
          let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));
          return btoa(s);
        }""",channel)
        data.append(np.frombuffer(base64.b64decode(encoded),dtype='<f4'))
    backing=np.stack(data,axis=1)
    browser.close()
sf.write(OUT/"backing.wav",backing,48000)
for label in ("mood","guided"):
    model,rate=sf.read(OUT/(label+"1.wav"))
    # Equal RMS and identical low cut leave space for the app's bass in both mixes.
    layer=sosfilt(butter(2,130,fs=rate,output="sos",btype="highpass"),model,axis=0)
    layer*=.6*np.sqrt(np.mean(backing**2)/np.mean(layer**2))
    mix=backing+layer
    mix[-38400:] *= np.linspace(1,0,38400)[:,None]
    assert np.isfinite(mix).all() and abs(mix).max()<1
    sf.write(OUT/(label+"-mix.wav"),mix,rate)
    print(label,"peak",float(abs(mix).max()),"rms",float(np.sqrt(np.mean(mix**2))))
    subprocess.run(["ffmpeg","-loglevel","error","-y","-i",str(OUT/(label+"-mix.wav")),"-b:a","192k",
                    "-metadata","comment=Generated with Google Magenta RealTime mrt2_small and Session Score",str(OUT/(label+"-mix.mp3"))],check=True)
