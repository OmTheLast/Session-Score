"""Serve the repo with python3 -m http.server, then run with its localhost URL. Uses real offline Web Audio, writes QA metrics and a sample under .local/audio-smoke/."""
import json,sys,base64,wave
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(".local/audio-smoke");root.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
 browser=p.chromium.launch(channel='chrome',headless=True)
 page=browser.new_page()
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(sys.argv[1]+'/demo/')
 expect(page.locator('#play')).to_be_enabled()
 page.locator('#play').click();expect(page.locator('#play')).to_have_text('Stop demo')
 page.get_by_role('button',name='Edit code',exact=True).click()
 expect(page.locator('#status')).to_contain_text('Edit code')
 page.locator('#effects').uncheck();page.locator('#effects').check()
 page.locator('#play').click();expect(page.locator('#mix')).to_have_text('Silent')
 result=page.evaluate('''async () => {
  const {AudioEngine}=await import('/dashboard/audio.js');
  const {addEffects,EFFECT_DEFAULTS}=await import('/dashboard/effects.js');
  const {DarkScore}=await import('/dashboard/dark-track.js');
  const {preset}=await import('/dashboard/model.js');
  async function render(name,mode,maximum=false) {
   const config=preset(name),stepSeconds=60/config.bpm/4;
   const rate=24000,ctx=new OfflineAudioContext(2,Math.ceil(rate*(64*stepSeconds+3)),rate),audio=new AudioEngine();
   audio.context=ctx;audio.master=ctx.createGain();audio.master.gain.value=.4125;
   const compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-14;compressor.ratio.value=8;
   audio.master.connect(compressor).connect(ctx.destination);
   const fx=addEffects(audio);fx.configure(maximum?{enabled:true,reverb:100,delay:100,movement:100,duck:100}:EFFECT_DEFAULTS);
   const score=new DarkScore();fx.steer(config.bpm);
   // Schedule only one short batch at a time, as the real scheduler does.
   function notes(first,last) {for(let step=first;step<last;step++) {
    if(step%16===0)for(const action of ['read','edit','command']){score.event(action,'fixture',config);fx.action(action);}
    for(const n of score.next(config))audio.hit(n.sound,n.note,n.level,step*stepSeconds+.01,1,n.steps*stepSeconds-.02,n.bus);
   }}
   notes(0,8);
   const checkpoint=ctx.suspend(mode==='sample'?8*stepSeconds-.05:.5);
   const rendered=ctx.startRendering();await checkpoint;
   if(mode==='stop')audio.stop();
   else if(mode==='release')audio.release(.8);
   else {
    for(let first=8;first<64;first+=8){
     notes(first,first+8);
     if(first+8<64){const checkpoint=ctx.suspend((first+8)*stepSeconds-.05);await ctx.resume();await checkpoint;}
    }
   }
   await ctx.resume();const buffer=await rendered;
   const data=buffer.getChannelData(0);let peak=0,after=0,energy=0;
   const silenceAfter=mode==='stop'?.65:1.5;
   for(let i=0;i<data.length;i++) {if(!Number.isFinite(data[i]))throw Error('Nonfinite sample');peak=Math.max(peak,Math.abs(data[i]));energy+=data[i]*data[i];if(i/rate>silenceAfter)after=Math.max(after,Math.abs(data[i]));}
   let pcm;
   if(name==='electronic'&&mode==='sample'&&!maximum){const bytes=new Uint8Array(data.length*4),view=new DataView(bytes.buffer);for(let i=0;i<data.length;i++)for(let ch=0;ch<2;ch++)view.setInt16(i*4+ch*2,Math.max(-1,Math.min(1,buffer.getChannelData(ch)[i]))*32767,true);let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));pcm=btoa(str);}
   return {name,mode,maximum,peak,after,rms:Math.sqrt(energy/data.length),pcm};
  }
  const results=[];
  for(const mode of ['stop','release'])results.push(await render('electronic',mode));
  for(const name of ['classical','electronic','hyperpop'])for(const maximum of [false,true])results.push(await render(name,'sample',maximum));
  return results;
 }''')
 for r in result:
  if r.get('pcm'):
   with wave.open(str(root/'effects-sample.wav'),'wb') as out:out.setnchannels(2);out.setsampwidth(2);out.setframerate(24000);out.writeframes(base64.b64decode(r.pop('pcm')))
  else:r.pop('pcm',None)
  assert r['peak']<.99,r
  if r['mode']!='sample':assert r['after']<1e-6,r
 assert not errors,errors
 (root/'audio-metrics.json').write_text(json.dumps(result,indent=2))
 print(json.dumps(result,indent=2))
 browser.close()
