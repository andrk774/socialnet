import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {recordStory,storyCodec} from "./story-recording.js";
import {MaskPicker} from "./mask-picker.js";
import {FaceOverlay} from "./face-overlay.js";

// Recording is silent and local. The composer handles explicit publication.
// On tab hide or dialog close release tracks even if permission resolves later.
export function StoryCamera({onShot}:{onShot:(file:File)=>void}){
 const [open,start]=useState(false),[ready,setReady]=useState(false);
 const [note,say]=useState(""),[icon,choose]=useState("👑");
 const video=useRef<HTMLVideoElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const overlay=useRef<FaceOverlay|null>(null);
 const capture=useRef(0);
 const stop=useRef<((discard?:boolean)=>void)|null>(null);
 const [elapsed,tick]=useState<number|null>(null);
 const codec=storyCodec();
 useEffect(()=>{
  if(elapsed===null)return;
  const time=performance.now();
  const timer=window.setInterval(()=>tick(Math.min(30,Math.floor((performance.now()-time)/1000))),250);
  return()=>clearInterval(timer);
 },[elapsed!==null]);
 function shutdown(){
  capture.current++;stop.current?.(true);stop.current=null;tick(null);start(false);
 }
 function record(){
  if(!canvas.current||!ready||stop.current)return;
  const id=++capture.current;
  try{
   stop.current=recordStory(canvas.current,codec,(file,message)=>{
    if(capture.current!==id)return;
    stop.current=null;tick(null);
    if(!file){say(message);return}
    onShot(file);shutdown();
   });
   tick(0);
  }catch{say("Браузер не смог начать запись. Можно сделать фото.")}
 }
 useEffect(()=>{
  if(!open)return;
  let live=true,frame=0,stream:MediaStream|undefined;
  const el=video.current!,out=canvas.current!;
  const face=new FaceOverlay("/static/call-effects/face-worker.js",()=>{
   if(live){say("Отслеживание недоступно. Камера работает без маски.");choose("");face.set("",true,.5,.46,.28)}
  });
  overlay.current=face;
  face.set(icon,false,.5,.46,.28);
  function draw(){
   if(!live)return;
   if(el.readyState>=2&&el.videoWidth>0){
    const scale=Math.min(1,1280/Math.max(el.videoWidth,el.videoHeight));
    const width=Math.round(el.videoWidth*scale),height=Math.round(el.videoHeight*scale);
    if(out.width!==width||out.height!==height){out.width=width;out.height=height}
    const ctx=out.getContext("2d");
    if(!ctx){say("Камера недоступна.");start(false);return}
    ctx.drawImage(el,0,0,width,height);face.draw(ctx,el);setReady(true);
   }
   frame=requestAnimationFrame(draw);
  }
  const hide=()=>{if(document.hidden)shutdown()};
  window.addEventListener("pagehide",shutdown);
  document.addEventListener("visibilitychange",hide);
  void navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:"user"}}).then(async media=>{
   if(!live){media.getTracks().forEach(t=>t.stop());return}
   stream=media;el.srcObject=media;await el.play();draw();
  }).catch(()=>{if(live){say("Нет доступа к камере. Разрешите его в браузере или выберите фотографию.");start(false)}});
  return ()=>{
   live=false;capture.current++;stop.current?.(true);stop.current=null;window.removeEventListener("pagehide",shutdown);cancelAnimationFrame(frame);face.reset();overlay.current=null;
   document.removeEventListener("visibilitychange",hide);
   stream?.getTracks().forEach(t=>t.stop());el.srcObject=null;
  };
 },[open]);
 if(!navigator.mediaDevices?.getUserMedia)return null;
 return <section>
 {!open?<button class="ghost" type="button" onClick={()=>{setReady(false);say("");start(true)}}>Камера и маски</button>:
 <div>
  <video hidden ref={video} muted playsInline/>
  <canvas ref={canvas} aria-label="Маска в реальном времени" style={{maxWidth:"100%",maxHeight:"42dvh"}}/>
  <MaskPicker mode="camera" value={icon} select={value=>{
   choose(value);say("");overlay.current?.set(value,false,.5,.46,.28)
  }}/>
  <small>Покажите лицо в кадре. Обработка идёт на устройстве. Проверьте положение маски перед снимком.</small>
  {codec&&<div class="story-recording">
   {elapsed===null?<><small>Видео до 30 секунд без микрофона. Перед публикацией можно посмотреть запись.</small>
    <button class="primary" type="button" disabled={!ready} onClick={record}>Записать видео</button></>:
   <><span role="timer">Запись · 0:{String(elapsed).padStart(2,"0")} / 0:30</span>
    <button class="primary" type="button" disabled={elapsed<2} onClick={()=>stop.current?.()}>Завершить запись</button>
    <button class="ghost" type="button" onClick={()=>{capture.current++;stop.current?.(true);stop.current=null;tick(null)}}>Отменить запись</button></>}
  </div>}
  <div class="row"><button class="primary" type="button" disabled={!ready||elapsed!==null} onClick={()=>{
   const id=++capture.current;
   canvas.current?.toBlob(blob=>{
    if(id!==capture.current)return;
    if(!blob){say("Не удалось сохранить снимок.");return}
    onShot(new File([blob],"story.jpg",{type:"image/jpeg"}));start(false);say("");
   },"image/jpeg",.94)
  }}>Сделать снимок</button>
  <button class="ghost" type="button" onClick={shutdown}>Выключить камеру</button></div>
 </div>}
 {note&&<p role="status">{note}</p>}
 </section>
}
