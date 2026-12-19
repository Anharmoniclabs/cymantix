// Loaded on both sites. Only the loopback launcher enables this source.
(function(){
 'use strict';
 if(!localLinux||location.hostname!=='127.0.0.1')return;
 const button=$('bLinux');
 button.hidden=false;
 $('linuxInfo').hidden=false;
 $('linuxHelp').hidden=true;
 const rate=48000;

 async function startLinux(){
  if(captureWatch?.kind==='linux'&&srcNode)return;
  const request=++sourceRequest;
  const controller=new AbortController();
  const pending=new Set();
  let reader,bus,deadline;
  function release(){
   clearTimeout(deadline);
   controller.abort();
   if(reader)reader.cancel().catch(()=>{});
   for(const chunk of pending){chunk.stop();chunk.disconnect();}
   pending.clear();
  }
  try{
   await ensureCtx();
   if(request!==sourceRequest)return;
   bus=ctx.createGain();
   useSource(bus,false,release);mark('bLinux');
   watchCapture('linux','Linux output');
   deadline=setTimeout(()=>controller.abort(),10000);
   const response=await fetch('speaker.pcm',{
    method:'POST',headers:{'X-Cymantix-Audio':'start'},
    // Preserve the same-origin POST header even on browsers with strict referrer defaults.
    signal:controller.signal,cache:'no-store',redirect:'error',referrerPolicy:'same-origin'
   });
   if(response.status===403)throw Error('Only the original local player can start capture. Reopen the link printed in the terminal.');
   if(response.status===409)throw Error('Another player is already listening. Stop it first.');
   if(!response.ok||!response.body)throw Error('Could not open the default speaker monitor. Check the launcher terminal.');
   reader=response.body.getReader();
   clearTimeout(deadline);
   // Transport signed 16-bit mono at 48 kHz. HTTP chunks can split any sample.
   // Schedule contiguous 40 ms AudioBuffers so Web Audio handles rate conversion.
   const block=new Uint8Array(3840),view=new DataView(block.buffer);
   let used=0,next=0;
   while(srcNode===bus){
    const {value,done}=await reader.read();
    if(done)throw Error('The speaker monitor disconnected. Click Listen to reconnect.');
    if(srcNode!==bus)return;
    for(let offset=0;offset<value.byteLength;){
     const count=Math.min(block.length-used,value.length-offset);
     block.set(value.subarray(offset,offset+count),used);
     used+=count;offset+=count;
     if(used!==block.length)continue;
     used=0;
     const now=ctx.currentTime;
     // Bound the live queue if the tab was frozen or a background read is late.
     if(next>now+.40)continue;
     if(next<now+.005)next=now+.10;
     const buffer=ctx.createBuffer(1,block.length/2,rate),samples=buffer.getChannelData(0);
     for(let i=0;i<samples.length;i++)samples[i]=view.getInt16(2*i,true)/32768;
     const chunk=ctx.createBufferSource();
     chunk.buffer=buffer;chunk.connect(bus);pending.add(chunk);
     chunk.onended=()=>{pending.delete(chunk);chunk.disconnect();};
     chunk.start(next);next+=buffer.duration;
    }
   }
  }catch(error){
   if(bus&&srcNode!==bus)return;
   if(!bus&&request!==sourceRequest)return;
   if(bus)stopAudio();else release();
   setStatus(error.name==='AbortError'?'Speaker connection timed out. Check that your output is active.':error.message);
  }
 }
 button.onclick=startLinux;
 window.addEventListener('pagehide',()=>{if(captureWatch?.kind==='linux')stopAudio();});
})();
