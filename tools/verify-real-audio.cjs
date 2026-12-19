// A second browser tab plays a WAV. No media API, chooser result or stream is mocked.
// Run via check-linux-monitor.sh so audio cannot come from a real microphone.
const assert=require('node:assert/strict');
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events');
const readline=require('node:readline');
const {chromium,firefox}=require('playwright');
const title='Cymantix playback fixture';
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const pactl=(...args)=>execFileSync('pactl',args,{encoding:'utf8'}).trim();
const captureCount=()=>pactl('list','short','source-outputs').split('\n').filter(Boolean).length;
function wav(hz){
 const n=48000*3,b=Buffer.alloc(44+n*2);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(48000,24);b.writeUInt32LE(96000,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++)b.writeInt16LE(Math.round(12000*Math.sin(2*Math.PI*hz*i/48000)),44+2*i);
 return b;
}
async function run(engine,url){
 const isFirefox=engine===firefox;
 const browser=await engine.launch(isFirefox?
  {headless:false,firefoxUserPrefs:{'media.cubeb.backend':'pulse','media.autoplay.default':0}}:
  {headless:false,args:['--no-sandbox','--disable-dev-shm-usage','--auto-select-tab-capture-source-by-title='+title]});
 let page;
 const errors=[];
 try{
  const context=await browser.newContext();
  const music=await context.newPage();
  // A normal media element and a separate document, not a stream injected into Cymantix.
  await music.route('http://127.0.0.1:8765/test-player',route=>route.fulfill({
   contentType:'text/html',body:'<title>'+title+'</title><audio loop></audio><button>Play</button><script>const a=document.querySelector("audio");document.querySelector("button").onclick=()=>a.paused?a.play():a.pause()</script>'
  }));
  await music.route('http://127.0.0.1:8765/test.wav',route=>route.fulfill({contentType:'audio/wav',body:wav(425)}));
  await music.goto('http://127.0.0.1:8765/test-player');
  await music.evaluate(()=>document.querySelector('audio').src='/test.wav');
  await music.click('button');
  await music.waitForFunction(()=>document.querySelector('audio').currentTime>.1);
  page=await context.newPage();
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',r=>{if(r.url().endsWith('/speaker.pcm'))console.log('Monitor HTTP status',r.status());});
  page.on('console',e=>{if(e.type()==='error')console.log('Console',e.text().slice(0,350));});
  await page.goto(url+'?cpu');
  await page.waitForFunction(()=>modelReady);
  const start=isFirefox?'#bLinux':'#bTab';
  assert.equal(await page.locator('#bLinux').isVisible(),isFirefox);
  if(isFirefox)assert.equal(captureCount(),0);
  await page.click(start);
  if(!isFirefox){
   await page.waitForFunction(()=>captureWatch?.kind==='tab'||document.querySelector('#systemPanel').hidden===false,null,{timeout:15000});
   await page.bringToFront();
   assert(await page.evaluate(()=>captureWatch?.track?.kind==='audio'&&captureWatch.track.readyState==='live'));
  }
  const hasSound=()=>page.waitForFunction(()=>captureWatch?.state==='live'&&
   Math.abs(physicalModel.analysis?.fft.frequencyHz-425)<2&&plate.lastField?.rms>.01&&plate.level>0,null,{timeout:18000});
  await hasSound();
  if(isFirefox)assert.equal(captureCount(),1);
  const measured=await page.evaluate(()=>({
   route:captureWatch.kind,peak:physicalModel.analysis.fft.frequencyHz,inputRms:plate.lastReport.rms,
   plateRms:plate.lastField.rms,grains:plate.level,echo:outGain.gain.value,
   status:document.querySelector('#st').textContent
  }));
  assert.equal(measured.echo,0);
  assert.match(measured.status,/Receiving/);
  console.log(engine.name(),browser.version(),'PASS second tab -> capture -> worklet -> field',measured);
  await music.evaluate(()=>document.querySelector('audio').pause());
  await page.waitForFunction(()=>['silent','muted'].includes(captureWatch?.state)&&physicalModel.analysis?.rms<1e-7,null,{timeout:12000});
  await music.evaluate(()=>document.querySelector('audio').play());
  await hasSound();
  await page.click('#bStop');
  await page.waitForFunction(()=>!srcNode&&!captureWatch&&physicalModel.analysis?.rms<1e-7);
  if(isFirefox){
   for(let i=0;i<60&&captureCount();i++)await delay(100);
   assert.equal(captureCount(),0,'monitor must stop when disconnected');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',engine.name(),'pause, silence detection, resume, no echo and stop');
 }catch(error){
  if(page)console.log('Capture diagnostics:',await page.evaluate(()=>({
    source:document.querySelector('#st')?.textContent,signal:document.querySelector('#signalStatus')?.textContent,
    status:document.querySelector('#responseStatus')?.textContent,level:document.querySelector('#inputDb')?.textContent,
    peak:document.querySelector('#peakHz')?.textContent,visibility:document.visibilityState
  })).catch(()=>null),errors);
  console.log('Pulse devices:',pactl('list','short','sink-inputs'),pactl('list','short','source-outputs'));
  throw error;
 }finally{await browser.close();}
}
(async()=>{
 assert.equal(pactl('get-default-sink'),'cymantix_test');
 const server=spawn('python3',['-u','cymantix-linux.py','--checkout','--no-open'],{stdio:['ignore','pipe','inherit']});
 try{
  const lines=readline.createInterface({input:server.stdout});
  const url=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>reject(Error('Linux launcher never started')),10000);
   lines.on('line',line=>{if(line.startsWith('http://127.0.0.1:')){clearTimeout(timer);resolve(line);}else console.log(line);});
  });
  const failures=[];
  for(const [engine,address] of [[firefox,url],[chromium,'http://127.0.0.1:8765/']]){
   try{await run(engine,address);}catch(error){console.error(engine.name(),error);failures.push(engine.name());}
  }
  assert.deepEqual(failures,[]);
 }finally{if(server.exitCode===null){server.kill('SIGINT');await once(server,'exit');}}
})().catch(error=>{console.error(error);process.exitCode=1;});
