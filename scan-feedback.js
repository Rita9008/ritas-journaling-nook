// Local scan feedback: no audio assets, network data, or automatic microphone/camera access.
const KEY="ritaScanSoundV1";
export function createScanAudio({Context,storage}={}){
 let enabled=true,context=null,resuming=null,nextTime=0;
 try{enabled=storage?.getItem(KEY)!=="off";}catch{}
 const api={get enabled(){return enabled;},get unlocked(){return context?.state==="running";},
  async unlock(){if(!enabled||!Context)return false;try{if(!context||context.state==="closed")context=new Context();if(context.state==="running")return true;if(!resuming)resuming=Promise.resolve(context.resume()).then(()=>context.state==="running").catch(()=>false).finally(()=>{resuming=null;});return await resuming;}catch{return false;}},
  setEnabled(v){enabled=!!v;try{storage?.setItem(KEY,enabled?"on":"off");}catch{}return enabled;},
  async cue(success){if(!enabled||!context)return false;try{if(context.state!=="running"&&!(resuming&&await resuming))return false;const start=Math.max(context.currentTime+.015,Math.min(nextTime,context.currentTime+.5));
   const tones=success?[[0,1000,.10]]:[[0,550,.085],[.145,450,.09]];nextTime=start+(success?.13:.27);
   for(const [offset,freq,duration] of tones){const at=start+offset,o=context.createOscillator(),g=context.createGain();o.type="sine";o.frequency.setValueAtTime(freq,at);g.gain.setValueAtTime(.001,at);g.gain.linearRampToValueAtTime(.2,at+.008);g.gain.exponentialRampToValueAtTime(.001,at+duration);o.connect(g);g.connect(context.destination);o.start(at);o.stop(at+duration+.005);o.onended=()=>{try{o.disconnect();g.disconnect();}catch{}};}
   return true;}catch{return false;}
 }};
 return api;
}
const safeStorage=()=>{try{return globalThis.localStorage}catch{return undefined}};
const sound=createScanAudio({Context:globalThis.AudioContext||globalThis.webkitAudioContext,storage:safeStorage()});
export const scanCue=ok=>sound.cue(ok);
export function armScanSound(){return sound.unlock();}
const soundButtons=new Set();let attempted=false;
export function bindScanSound(button,gestureTarget){
 if(!button)return;
 function label(){button.textContent=!sound.enabled?"扫码音：关":sound.unlocked?"扫码音：开":attempted?"扫码音：开（音频不可用）":"开启扫码音";button.setAttribute("aria-pressed",String(sound.enabled));}
 soundButtons.add({button,label});const labels=()=>{for(const item of soundButtons){if(!item.button.isConnected)soundButtons.delete(item);else item.label();}};label();
 button.onclick=async()=>{if(!sound.enabled){sound.setEnabled(true);attempted=true;await sound.unlock();await sound.cue(true);}else if(!sound.unlocked&&!attempted){attempted=true;await sound.unlock();await sound.cue(true);}else sound.setEnabled(false);labels();};
 const unlock=()=>{if(sound.enabled)void sound.unlock().then(labels);};
 // Tapping into an input or using a physical keyboard is an intentional gesture.
 if(gestureTarget){gestureTarget.addEventListener("pointerdown",unlock,{passive:true});gestureTarget.addEventListener("keydown",unlock);}
}
export function createCameraGate({releaseMs=650,repeatMs=550}={}){
 let code="",seen=0,first=0,notified=false,accepted=false,blocked=new Set();
 return {clear(){code="";seen=first=0;notified=accepted=false;blocked.clear();},resume(now,extra=""){blocked=new Set([code,String(extra||"").trim()].filter(Boolean));seen=first=now;notified=true;},observe(value,now){const v=String(value||"").trim();if(!v){if((code||blocked.size)&&now-seen>=releaseMs)this.clear();return "none";}if(blocked.has(v)){seen=now;return "none";}if(blocked.size)blocked.clear();
   if(v!==code||now-seen>=releaseMs){code=v;first=seen=now;notified=false;accepted=false;return "accept";}
   seen=now;if(accepted&&!notified&&now-first>=repeatMs){notified=true;return "duplicate";}return "none";
  },markAccepted(ok){accepted=!!ok;}};
}
let decoderPromise=null;
function loadJsQr(){
 if(typeof globalThis.jsQR==="function")return Promise.resolve(globalThis.jsQR);
 if(decoderPromise)return decoderPromise;
 decoderPromise=new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="/vendor/jsQR.js?v=1.4.0";script.onload=()=>typeof globalThis.jsQR==="function"?resolve(globalThis.jsQR):reject(Error("二维码解码器未载入"));script.onerror=()=>reject(Error("二维码解码器载入失败"));document.head.append(script);}).catch(e=>{decoderPromise=null;throw e;});return decoderPromise;
}
// Center region keeps native camera pixels; cropping is not digital zoom or enlargement.
export function cameraFrameRegion(width,height,center=false){const w=Number(width),h=Number(height);if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return null;const sw=center?Math.max(1,Math.round(w*.60)):w,sh=center?Math.max(1,Math.round(h*.60)):h,sx=center?Math.round((w-sw)/2):0,sy=center?Math.round((h-sh)/2):0,max=center?1600:1280,ratio=Math.min(1,max/Math.max(sw,sh));return {sx,sy,sw,sh,width:Math.max(1,Math.round(sw*ratio)),height:Math.max(1,Math.round(sh*ratio))};}
export function decodeCameraJsQr(source,canvas,ctx,decode,center=false){const r=cameraFrameRegion(source.videoWidth,source.videoHeight,center);if(!r||!ctx||!decode)return "";if(canvas.width!==r.width)canvas.width=r.width;if(canvas.height!==r.height)canvas.height=r.height;ctx.drawImage(source,r.sx,r.sy,r.sw,r.sh,0,0,r.width,r.height);const data=ctx.getImageData(0,0,r.width,r.height);return decode(data.data,data.width,data.height,{inversionAttempts:"attemptBoth"})?.data||"";}
let cameraStyle=null;
export function bindQrCamera({button,video,status,onScan,onDuplicate,onError}){
 if(!button||!video)return ()=>{};
 if(!cameraStyle){cameraStyle=document.createElement("style");cameraStyle.textContent=".scan-camera-status video{display:block;width:min(100%,420px);max-height:260px;object-fit:contain;background:#111;border-radius:8px;margin:6px 0}.scan-camera-status video[hidden]{display:none!important}.scan-camera-status small{display:block;font-size:12px;overflow-wrap:anywhere}.scan-camera-status small:empty{display:none}";document.head.append(cameraStyle);}
 let stream=null,token=0,epoch=0,running=false,paused=false,timer=0,observer=null,frameLoop=null,gate=createCameraGate();
 const canvas=document.createElement("canvas"),ctx=canvas.getContext("2d",{willReadFrequently:true});
 const state=text=>{if(status)status.textContent=text;};
 function stop(){token++;epoch++;running=false;paused=false;frameLoop=null;clearTimeout(timer);timer=0;for(const track of stream?.getTracks()||[])track.stop();stream=null;video.srcObject=null;video.hidden=true;button.textContent="相机扫码";button.disabled=false;gate.clear();}
 function error(text){state(text);void sound.cue(false);if(onError)onError(text);}
 function pause(){if(!running||paused)return false;paused=true;epoch++;clearTimeout(timer);timer=0;for(const track of stream?.getVideoTracks()||[])track.enabled=false;video.pause();state("相机已暂停，返回扫码后继续。");return true;}
 async function resume(suppress=""){if(!running||!paused)return false;paused=false;epoch++;gate.resume(performance.now(),suppress);if(!stream)return true;for(const track of stream?.getVideoTracks()||[])track.enabled=true;try{await video.play();if(running&&!paused){state("继续扫码，请移开刚才的二维码。");void frameLoop?.();}return true;}catch(e){stop();error("相机无法恢复，请重新开启："+e.message);return false;}}
 async function start(){if(running){stop();state("相机已停止，仍可手工扫码。");return;}void sound.unlock();const mine=++token;running=true;button.textContent="停止相机";state("等待相机授权…");video.hidden=false;
  try{if(!navigator.mediaDevices?.getUserMedia)throw Error("此浏览器未提供相机权限，请在 HTTPS Safari 中打开");
   // Permission is requested synchronously from this explicit button action.
   const requested=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:"environment"},width:{ideal:1920},height:{ideal:1080}}});
   if(mine!==token||!button.isConnected){for(const tr of requested.getTracks())tr.stop();return;}stream=requested;video.muted=true;video.playsInline=true;video.srcObject=stream;await video.play();
   // Continuous autofocus where the actual camera reports that capability. Unsupported iOS browsers keep their defaults.
   try{const track=requested.getVideoTracks()[0],caps=track?.getCapabilities?.();if(caps?.focusMode?.includes("continuous"))await track.applyConstraints({advanced:[{focusMode:"continuous"}]});}catch{}
   let detector=null,decode=null;try{if(typeof BarcodeDetector==="function"){const formats=await BarcodeDetector.getSupportedFormats();if(formats.includes("qr_code"))detector=new BarcodeDetector({formats:["qr_code"]});}}catch{}
   try{decode=await loadJsQr();}catch(e){if(!detector)throw e;}if(mine!==token)return;
   state("请将二维码放在画面中央，慢慢靠近直到清晰；勿贴得太近。同一件移开后可再次扫码。"+(video.videoWidth?"（相机 "+video.videoWidth+"×"+video.videoHeight+"）":""));let frames=0;
   async function frame(){const currentEpoch=epoch;if(mine!==token||!running||paused)return;if(!button.isConnected||button.closest("[hidden]")||document.hidden){stop();return;}let raw="";
    try{if(video.readyState>=2&&video.videoWidth){frames++;if(detector){try{const result=await detector.detect(video);raw=result[0]?.rawValue||"";}catch(e){detector=null;if(!decode)decode=await loadJsQr();}}if(!raw&&decode){const center=frames%3!==0;raw=decodeCameraJsQr(video,canvas,ctx,decode,center);}}}
    catch(e){if(mine!==token||paused||currentEpoch!==epoch)return;stop();error("相机扫码失败："+e.message);return;}
    if(mine!==token||paused||currentEpoch!==epoch)return;
    const outcome=gate.observe(raw,performance.now());if(outcome==="accept"){try{const ok=onScan(raw);gate.markAccepted(ok===true);state(ok===true?"扫码成功，移开二维码后可继续。":"未加入，请核对 SKU 或选择具体款式。");}catch(e){gate.markAccepted(false);error("扫码处理失败："+e.message);}}
    else if(outcome==="duplicate"){state("同一码重复停留，请移开后再扫。");if(onDuplicate)onDuplicate();void sound.cue(false);}
    if(!paused&&currentEpoch===epoch)timer=setTimeout(frame,160);
   }frameLoop=frame;if(paused){for(const track of requested.getVideoTracks())track.enabled=false;video.pause();}else void frame();
  }catch(e){if(mine!==token)return;stop();error("无法开启相机："+(e.message||"请核对浏览器权限"));}
 }
 button.onclick=start;video.hidden=true;
 const hide=()=>{if(document.hidden&&running)stop();};document.addEventListener("visibilitychange",hide);
 observer=new MutationObserver(()=>{if(!button.isConnected){stop();observer.disconnect();document.removeEventListener("visibilitychange",hide);}else if(running&&button.closest("[hidden]"))stop();});
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
 const dispose=()=>{stop();observer?.disconnect();document.removeEventListener("visibilitychange",hide);};dispose.pause=pause;dispose.resume=resume;dispose.isRunning=()=>running;dispose.isPaused=()=>paused;return dispose;
}
