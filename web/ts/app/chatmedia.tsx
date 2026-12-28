import { AnimatedGift, GreetingCard, QueueLiveFile } from "./live-chat.js";
import { anonymousDefault } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, fetchBlob, get, post, upload } from "./api.js";
import { coins } from "./coins.js";
import { ErrorLine, RichText, Loading, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";

export type VideoMessage = {id:string; duration_sec:number; url:string};
export function PrivateVideo({url}:{url:string}) {
  const [src,setSrc]=useState(""); const [error,setError]=useState<unknown>(null); const [busy,setBusy]=useState(false);
  const object=useRef(""); const alive=useRef(true);
  useEffect(()=>()=>{alive.current=false;URL.revokeObjectURL(object.current);},[]);
  async function load(){if(busy)return;setBusy(true);try{const blob=await fetchBlob(url);if(alive.current){object.current=URL.createObjectURL(blob);setSrc(object.current);}}catch(e){if(alive.current)setError(e);}finally{if(alive.current)setBusy(false);}}
  return <div class="chat-video"><ErrorLine error={error}/>{src?<video controls playsInline preload="metadata" src={src}/>:<button disabled={busy} onClick={load}>{busy?"Загрузка…":"▶ Видеосообщение"}</button>}</div>;
}

// Mask the actual video before encoding. A circular preview alone would
// otherwise upload the edges of the room outside the visible frame.
function circularStream(camera:HTMLVideoElement,source:MediaStream){
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=480;
  const context=canvas.getContext("2d",{alpha:false});
  if(!context||!canvas.captureStream)throw new ApiError(400,"camera_unavailable","В этом браузере запись кружков недоступна.");
  context.beginPath();context.arc(240,240,240,0,Math.PI*2);context.clip();
  const draw=()=>{
    const w=camera.videoWidth,h=camera.videoHeight,size=Math.min(w,h);
    if(size>0&&camera.readyState>=2)context.drawImage(camera,(w-size)/2,(h-size)/2,size,size,0,0,480,480);
  };
  draw();
  const stream=canvas.captureStream(24);
  source.getAudioTracks().forEach(track=>stream.addTrack(track));
  const render=window.setInterval(draw,1000/24);
  return {stream,stop:()=>{clearInterval(render);stream.getTracks().forEach(track=>track.stop())}};
}

export function VideoRecorder({done,close}:{done:(v:VideoMessage)=>void;close:()=>void}) {
  const [state,setState]=useState("idle"); const [seconds,setSeconds]=useState(0); const [blob,setBlob]=useState<Blob|null>(null);
  const [src,setSrc]=useState(""); const [error,setError]=useState<unknown>(null);
  const release=useRef<()=>void>();
  const [round,setRound]=useState(false);
  const camera=useRef<HTMLVideoElement>(null);const rec=useRef<MediaRecorder|null>(null);const alive=useRef(true);
  const timer=useRef<ReturnType<typeof setInterval>>();const stream=useRef<MediaStream|null>(null);
  useEffect(()=>()=>{alive.current=false;clearInterval(timer.current);release.current?.();if(rec.current){rec.current.onstop=null;if(rec.current.state!=="inactive")rec.current.stop();}stream.current?.getTracks().forEach(t=>t.stop());},[]);
  useEffect(()=>{if(!blob){setSrc("");return;}const u=URL.createObjectURL(blob);setSrc(u);return()=>URL.revokeObjectURL(u);},[blob]);
  async function start(circle=false){setRound(circle);setError(null);setBlob(null);setState("permission");try{
    const s=await navigator.mediaDevices.getUserMedia({audio:true,video:{width:{ideal:480},height:{ideal:480},facingMode:"user"}});
    if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}stream.current=s;
    const mime=["video/webm;codecs=vp8,opus","video/mp4","video/webm"].find(x=>MediaRecorder.isTypeSupported(x));
    const video=camera.current;
    if(!video)throw new ApiError(400,"camera_unavailable","Камера недоступна.");
    video.srcObject=s;video.muted=true;
    await video.play();
    if(!alive.current){s.getTracks().forEach(t=>t.stop());return;}
    const masked=circle?circularStream(video,s):undefined;
    release.current=masked?.stop;
    const r=new MediaRecorder(masked?.stream??s,mime?{mimeType:mime,videoBitsPerSecond:800000}:undefined);rec.current=r;
    let size=0;const chunks:Blob[]=[];r.ondataavailable=e=>{chunks.push(e.data);size+=e.data.size;if(size>45*1024*1024&&r.state!=="inactive")r.stop();};
    r.onstop=()=>{clearInterval(timer.current);release.current?.();s.getTracks().forEach(t=>t.stop());if(alive.current){setBlob(new Blob(chunks,{type:r.mimeType}));setState("preview");}};
    r.start(500);setSeconds(0);setState("recording");
    const start=Date.now();timer.current=setInterval(()=>{const n=Math.floor((Date.now()-start)/1000);setSeconds(n);if(n>=59&&r.state!=="inactive")r.stop();},250);
  }catch(e){release.current?.();stream.current?.getTracks().forEach(t=>t.stop());if(alive.current){setError(e);setState("idle");}}}
  async function save(){if(!blob||state==="uploading")return;setState("uploading");setError(null);try{const v=await upload<VideoMessage>("/video-messages",new File([blob],blob.type.includes("mp4")?"message.mp4":"message.webm",{type:blob.type}));if(alive.current)done(v);}catch(e){if(alive.current){setError(e);setState("preview");}}}
  return <section class="chat-video video-compose" aria-label="Запись видеосообщения"><div class="chat-section-heading"><span class="chat-tool-symbol"><Icon name="video"/></span><div><h3>Ближе, чем текст</h3><p class="muted">До 60 секунд · до 50 МБ</p></div></div><p class="muted">Запишите короткое видео или выберите готовое. Перед отправкой можно посмотреть результат.</p><ErrorLine error={error}/>
    <video class={round?"round-camera":""} ref={camera} hidden={state!=="recording"&&state!=="permission"} muted playsInline/>
    {src&&<video src={src} controls playsInline/>}
    <div class="video-actions">{state==="recording"?<button class="primary recording-button" onClick={()=>rec.current?.stop()}>■ Завершить · {seconds} с</button>:<button class="primary" disabled={state==="permission"||state==="uploading"} onClick={()=>void start()}>{state==="permission"?"Ожидаем доступ к камере…":blob?"Записать заново":"Записать с камеры"}</button>}
      {state!=="recording"&&<button type="button" disabled={state==="permission"||state==="uploading"} onClick={()=>void start(true)}>Записать кружок</button>}
    </div>
    <label class="video-file"><Icon name="upload"/><strong>Выбрать видео с устройства</strong><small>MP4, WebM или MOV</small><input aria-label="Выбрать видео" type="file" accept="video/mp4,video/webm,video/quicktime" disabled={state==="recording"||state==="permission"||state==="uploading"} onChange={e=>{const f=e.currentTarget.files?.[0];if(f){if(f.size>50*1024*1024){setError(new ApiError(400,"local_validation","Максимум 50 МБ"));return;}setError(null);setBlob(f);setState("preview");}}}/></label>
    <div class="video-actions">{blob&&state!=="recording"&&<button class="primary" disabled={state==="uploading"||state==="permission"} onClick={save}>{state==="uploading"?"Обработка…":"Прикрепить к сообщению"}</button>}<button class="ghost" onClick={close}>Отмена</button></div><small class="muted">Прикрепление добавит видео в черновик сообщения.</small>
  </section>;
}

type Gift={id:number;name:string;price:number};
export function ChatGifts({recipient, username, close, onSent, attach}: {attach?:QueueLiveFile; recipient: number; username?: string; close: () => void; onSent?: () => void}) {
  const catalog = useLoad(() => get<{items: Gift[]}>("/gifts/catalog"), []);
  const [gift, setGift] = useState<Gift | null>(null);
  const [text, setText] = useState("");
  const [anonymous, setAnonymous] = useState(() => anonymousDefault());
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [key] = useState(() => crypto.randomUUID());
  const locked = useRef(false);
  const payload = useRef<{gift_id: number; message: string; anonymous: boolean; idempotency_key: string} | null>(null);

  async function send() {
    if (!gift || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    payload.current ??= {gift_id: gift.id, message: text, anonymous, idempotency_key: key};
    try {
      const receipt = await post<{balance: number}>(`/users/${recipient}/gifts`, payload.current);
      celebrate("gifts");
      setBalance(receipt.balance);
      onSent?.();
    } catch (e) { setError(e); }
    finally { locked.current = false; setBusy(false); }
  }
  return <section class="music-panel creator-gifts" aria-label="Отправить подарок">
    <h2>{username ? "Подарок для @" + username : "Подарок собеседнику"}</h2>
    {attach && balance===null && !busy && !payload.current && <GreetingCard attach={attach}/>}
    <ErrorLine error={error || catalog.error} />
    {balance !== null ? <p role="status">{gift&&<AnimatedGift name={gift.name} size={114}/>}Подарок отправлен. В кошельке осталось {coins(balance)}.</p> : <div>
      <p>Подарок и поздравление появятся в профиле. Монеты за подарок списываются с вашего баланса и не поступают получателю.</p>
      {!catalog.data && !catalog.error && <Loading />}
      <div class="row">
        {catalog.data?.items?.map(g => <button class="ghost" key={g.id} aria-pressed={gift?.id === g.id} disabled={busy || !!payload.current} onClick={() => setGift(g)}><AnimatedGift name={g.name} size={42}/> {g.name} · {coins(g.price)}</button>)}
      </div>
      {gift && <div>
        <label>Поздравление<textarea maxLength={200} value={text} disabled={busy || !!payload.current} onInput={e => setText(e.currentTarget.value)}/></label>
        <label class="check"><input type="checkbox" disabled={busy || !!payload.current} checked={anonymous} onChange={e => setAnonymous(e.currentTarget.checked)} /> Скрыть моё имя в профиле и уведомлении</label>
        {anonymous && <p class="muted">Поздравление останется в профиле. Не подписывайте его, если хотите скрыть имя.</p>}
        <button class="primary" disabled={busy} onClick={send}>{busy ? "Отправка…" : `Подтвердить за ${coins(gift.price)}`}</button>
      </div>}
    </div>}
    <button class="ghost" disabled={busy} onClick={close}>Закрыть</button>
  </section>;
}

export const chatServices=[{name:"Музыка",path:"/music"},{name:"Видео",path:"/videos"},{name:"Фотографии",path:"/photos"},{name:"Люди рядом",path:"/nearby"}];
export function ServiceCard({body}:{body:string}) {
  const mini=/(?:^|\n)Мини-приложение: ([^\r\n]{1,120})\n\/mini-apps\/([1-9]\d{0,15})$/.exec(body);
  if(mini&&Number.isSafeInteger(Number(mini[2])))return <div>
    {mini.index>0&&<p><RichText text={body.slice(0,mini.index)}/></p>}
    <a class="chat-service-card" href={`/mini-apps/${mini[2]}`}>Открыть мини-приложение · {mini[1]} →</a>
  </div>;
  const service=chatServices.find(s=>body.endsWith(`Сервис socialnet: ${s.name}\n${s.path}`));
  const prefix=service?body.slice(0,-`Сервис socialnet: ${service.name}\n${service.path}`.length).trim():"";
  return service?<div>{prefix&&<p><RichText text={prefix}/></p>}<a class="chat-service-card" href={service.path}>▦ {service.name} →</a></div>:<p><RichText text={body}/></p>;
}
