const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const elements=new Map();
class Option{constructor(text,value){this.textContent=text;this.value=value;}}
const canvasContext={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(im){this.painted=im;},drawImage(){},beginPath(){},rect(){},arc(){},fill(){},stroke(){}};
const element=id=>{
 if(!elements.has(id))elements.set(id,{id,textContent:'',disabled:false,hidden:true,value:'',options:[],replaceChildren(...items){this.options=items;this.value=items[0]?.value||'';},add(item){this.options.push(item);},style:{},classList:{toggle(){}},getContext:()=>canvasContext,pause(){},play:()=>Promise.reject(new Error('deliberately invalid file')),click(){}});
 return elements.get(id);
};
let failed=true;
const bytes=new ArrayBuffer(8+6*2+160*160*2*2),view=new DataView(bytes);
view.setUint32(0,2,true);view.setUint32(4,160,true);view.setFloat32(8,425.3,true);view.setFloat32(12,661,true);
const makeNode=()=>({connect(){},disconnect(){},frequency:{value:0,setTargetAtTime(){}},gain:{value:0},start(){},stop(){}});
class AudioContext{
 constructor(){this.destination=makeNode();this.currentTime=0;this.sampleRate=48000;}
 resume(){return Promise.resolve();}
 createAnalyser(){return makeNode();}
 createGain(){return makeNode();}
 createMediaStreamSource(){return makeNode();}
 createMediaElementSource(){return makeNode();}
 createOscillator(){return makeNode();}
}
class PhysicalPlateModel{configure(){}}
const mediaDevices={getDisplayMedia:async()=>({getAudioTracks:()=>[],getTracks:()=>[]}),enumerateDevices:async()=>[{kind:'audioinput',deviceId:'test-monitor',label:'Monitor of test output'}]};
let now=100;
const sandbox={Option,document:{getElementById:element,createElement:()=>element('offscreen')},window:{AudioContext},navigator:{mediaDevices},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},fetch:async()=>failed?{ok:false}:{ok:true,arrayBuffer:async()=>bytes},initGpu:()=>null,PhysicalPlateModel,requestAnimationFrame(){},setInterval:()=>1,clearInterval(){},VirtualPlate:{material:{gravity:9.8}},performance:{now:()=>now}};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('app.js','utf8'),sandbox);
const run=js=>vm.runInContext(js,sandbox),flush=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
 await flush();
 assert.equal(element('bShape').textContent,'Retry plate');
 assert.equal(element('bDemo').disabled,true);
 failed=false;await element('bShape').onclick();
 assert.equal(element('engineBadge').textContent,'CPU · 8,192 grains · 2 modes');
 assert.equal(element('bDemo').disabled,false);
 element('bField').onclick();run('draw()');
 assert.deepEqual(Array.from(canvasContext.painted.data.slice(0,4)),[18,28,39,255]);
 await element('bTab').onclick();
 assert.match(element('st').textContent,/No audio track/);await flush();assert.equal(element('systemPanel').hidden,false);assert.equal(element('inputDevice').value,'test-monitor');
 let resolveCapture;
 mediaDevices.getDisplayMedia=()=>new Promise(resolve=>{resolveCapture=resolve;});
 const pending=element('bTab').onclick();
 element('bStop').onclick();
 let stopped=false;const track={stop(){stopped=true;}};
 resolveCapture({getTracks:()=>[track],getAudioTracks:()=>[track]});
 await pending;assert.equal(stopped,true);assert.equal(run('srcNode'),null);assert.match(element('st').textContent,/Audio stopped/);
 // A captured track may exist but never deliver non-zero samples.
 const sharedTrack={readyState:'live',muted:false,addEventListener(){},stop(){this.readyState='ended';}};
 sandbox.MediaStream=class{constructor(tracks){assert.equal(tracks[0],sharedTrack);}};
 mediaDevices.getDisplayMedia=async options=>{
  assert.equal(options.video,true);assert.equal(options.audio,true);
  return {getAudioTracks:()=>[sharedTrack],getTracks:()=>[sharedTrack]};
 };
 await element('bTab').onclick();
 assert.match(element('st').textContent,/Checking shared tab/);
 now+=2500;run('observeCapture({rms:0});updateCaptureStatus()');
 assert.match(element('st').textContent,/receiving silence/);
 now+=50;run('observeCapture({rms:0.2});updateCaptureStatus()');
 assert.match(element('st').textContent,/Receiving shared tab/);
 sharedTrack.muted=true;run('updateCaptureStatus()');
 assert.match(element('st').textContent,/muted/);
 element('bStop').onclick();assert.equal(sharedTrack.readyState,'ended');
 let inputConstraints;let inputStopped=false;
 const monitorTrack={label:'Monitor of test output',getSettings:()=>({deviceId:'test-monitor'}),addEventListener(){},stop(){inputStopped=true;}};
 mediaDevices.getUserMedia=async constraints=>{inputConstraints=constraints;return {getTracks:()=>[monitorTrack],getAudioTracks:()=>[monitorTrack]};};
 await element('bConnectInput').onclick();
 assert.equal(inputConstraints.audio.deviceId.exact,'test-monitor');assert.equal(run('outGain.gain.value'),0);
 assert.match(element('st').textContent,/Checking Monitor of test output/);
 run('observeCapture({rms:0.2});updateCaptureStatus()');
 assert.match(element('st').textContent,/Receiving Monitor of test output/);
 element('bStop').onclick();assert.equal(inputStopped,true);
 element('fi').files=[{name:'bad.wav'}];await element('fi').onchange();
 assert.match(element('st').textContent,/Audio file: deliberately invalid file/);
 assert.equal(run('srcNode'),null);
 await run('tone(425.3)');
 assert.match(element('st').textContent,/Sine input: 425.3/);
 assert(run('srcNode'));
 element('bStop').onclick();
 assert.equal(run('srcNode'),null);
 console.log('PASS: retry, field paint, missing tab audio, canceled capture cleanup, explicit system monitor routing, file error and tone recovery.');
})().catch(error=>{console.error(error);process.exitCode=1;});
