const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const elements=new Map(),listeners=new Map();
const canvasContext={createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(im){this.painted=im;},drawImage(){},beginPath(){},rect(){},arc(){},fill(){},stroke(){}};
const element=id=>{
 if(!elements.has(id))elements.set(id,{id,textContent:'',disabled:false,style:{},classList:{toggle(){}},getContext:()=>canvasContext,pause(){},play:()=>Promise.reject(new Error('deliberately invalid file')),click(){}});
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
const mediaDevices={getDisplayMedia:async()=>({getAudioTracks:()=>[],getTracks:()=>[]})};
const sandbox={document:{getElementById:element,createElement:()=>element('offscreen')},window:{AudioContext},navigator:{mediaDevices},URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},fetch:async()=>failed?{ok:false}:{ok:true,arrayBuffer:async()=>bytes},initGpu:()=>null,PhysicalPlateModel,requestAnimationFrame(){},setInterval:()=>1,clearInterval(){},VirtualPlate:{material:{gravity:9.8}},performance:{now:()=>0}};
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
 assert.match(element('st').textContent,/No audio track/);
 let resolveCapture;
 mediaDevices.getDisplayMedia=()=>new Promise(resolve=>{resolveCapture=resolve;});
 const pending=element('bTab').onclick();
 element('bStop').onclick();
 let stopped=false;const track={stop(){stopped=true;}};
 resolveCapture({getTracks:()=>[track],getAudioTracks:()=>[track]});
 await pending;assert.equal(stopped,true);assert.equal(run('srcNode'),null);assert.match(element('st').textContent,/Audio stopped/);
 element('fi').files=[{name:'bad.wav'}];await element('fi').onchange();
 assert.match(element('st').textContent,/Audio file: deliberately invalid file/);
 assert.equal(run('srcNode'),null);
 await run('tone(425.3)');
 assert.match(element('st').textContent,/Sine input: 425.3/);
 assert(run('srcNode'));
 element('bStop').onclick();
 assert.equal(run('srcNode'),null);
 console.log('PASS: retry, field paint, missing tab audio, canceled capture cleanup, file error and tone recovery.');
})().catch(error=>{console.error(error);process.exitCode=1;});
