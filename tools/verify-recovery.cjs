const assert=require('node:assert/strict'),{chromium}=require('playwright');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE_PATH||undefined,args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  let first=true;
  await page.route('**/data/modes_square.bin',route=>{
    if(first){first=false;return route.fulfill({status:503,body:'temporary failure'});}
    return route.continue();
  });
  await page.goto('http://127.0.0.1:8765/?cpu');
  await page.waitForFunction(()=>document.querySelector('#bShape').textContent==='Retry plate');
  assert(await page.locator('#bDemo').isDisabled());
  await page.click('#bShape');
  await page.waitForFunction(()=>modelReady&&!document.querySelector('#bDemo').disabled);
  assert.match(await page.locator('#engineBadge').textContent(),/CPU.*modes/);
  await page.click('#bField');
  await page.waitForFunction(()=>paintedField===plate.lastField);
  assert.deepEqual(await page.evaluate(()=>Array.from(fg.getImageData(0,0,1,1).data)),[18,28,39,255]);
  // Simulate the unsupported-audio chooser without using a real screen or mic.
  await page.evaluate(()=>{navigator.mediaDevices.getDisplayMedia=async()=>new MediaStream();});
  await page.click('#bTab');
  await page.waitForFunction(()=>document.querySelector('#st').textContent.includes('No audio track'));
  assert.match(await page.locator('#st').textContent(),/browser or OS/);
  await page.evaluate(()=>{
   window.capturePending=new Promise(resolve=>{window.finishCapture=resolve;});
   navigator.mediaDevices.getDisplayMedia=()=>capturePending;
  });
  await page.click('#bTab');
  await page.click('#bStop');
  await page.evaluate(()=>{
    window.testStream=ctx.createMediaStreamDestination().stream;
    window.finishCapture(testStream);
  });
  await page.waitForFunction(()=>testStream.getAudioTracks()[0].readyState==='ended');
  assert.match(await page.locator('#st').textContent(),/Audio stopped/);
  assert(await page.evaluate(()=>srcNode===null));
  assert(await page.locator('#systemPanel').isVisible());
  // Replay real audio from a MediaStream through the system-input path. The
  // browser device chooser is simulated; the Web Audio / solver path is real.
  await page.evaluate(()=>{
   navigator.mediaDevices.enumerateDevices=async()=>[{kind:'audioinput',deviceId:'loopback-test',label:'Monitor of test output'}];
   navigator.mediaDevices.getUserMedia=async(constraints)=>{
    window.inputConstraints=constraints;
    window.loopbackTone=ctx.createOscillator();loopbackTone.frequency.value=660;
    const gain=ctx.createGain();gain.gain.value=.2;
    window.loopbackStream=ctx.createMediaStreamDestination();
    loopbackTone.connect(gain);gain.connect(loopbackStream);loopbackTone.start();
    return loopbackStream.stream;
   };
  });
  await page.click('#bSystem');
  await page.waitForFunction(()=>document.querySelector('#inputDevice').value==='loopback-test');
  await page.click('#bConnectInput');
  await page.waitForFunction(()=>Math.abs(physicalModel.analysis?.fft.frequencyHz-660)<10);
  assert(await page.evaluate(()=>inputConstraints.audio.deviceId.exact==='loopback-test'&&outGain.gain.value===0));
  await page.click('#bStop');
  await page.waitForFunction(()=>loopbackStream.stream.getAudioTracks()[0].readyState==='ended');
  await page.locator('#fi').setInputFiles({name:'invalid.wav',mimeType:'audio/wav',buffer:Buffer.from('invalid audio')});
  await page.waitForFunction(()=>document.querySelector('#st').textContent.startsWith('Audio file:'));
  assert(await page.evaluate(()=>srcNode===null));
  await page.click('#bDemo');
  await page.waitForFunction(()=>document.querySelector('#st').textContent.startsWith('Resonance sweep:'));
  assert(await page.evaluate(()=>!!srcNode));
  await page.click('#bStop');
  assert.deepEqual(errors,[]);
  console.log('PASS: failed model retry, source controls, initial field, no-audio capture, cancelled capture cleanup, system audio loopback routing/no echo, invalid media, tone recovery');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
