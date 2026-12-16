import { CallRoomsCard } from "./conference.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { api, get, post, fullName, UserCard, Page } from "./api.js";
import { me } from "./session.js";
import { on } from "./realtime.js";
import { Avatar, ErrorLine, ErrorNotice, Loading, Time, useLoad } from "./ui.js";

interface Call {id:number;caller_id:number;callee_id:number;video:boolean;status:string;offer?:string;answer?:string;peer:UserCard;created_at:string;answered_at?:string;ended_at?:string}
// Only these deliberately written messages bypass the generic network fallback.
class CallError extends Error {}
const live=(c:Call)=>c.status==="ringing"||c.status==="active";
const labels:Record<string,string>={ringing:"Вызов",active:"Принят",ended:"Завершён",declined:"Отклонён",missed:"Пропущен"};
export function startCall(peer:UserCard,video=false){window.dispatchEvent(new CustomEvent("socialnet-call",{detail:{peer,video}}));}
function StreamVideo({stream,muted=false}:{stream:MediaStream|null;muted?:boolean}){
 const ref=useRef<HTMLVideoElement>(null);
 useEffect(()=>{if(ref.current){ref.current.srcObject=stream;ref.current.play().catch(()=>{});}},[stream]);
 return <video ref={ref} autoPlay playsInline muted={muted} controls={!muted} aria-label={muted?"Ваша камера":"Собеседник"}/>;
}
function StreamAudio({stream}:{stream:MediaStream|null}){
 const ref=useRef<HTMLAudioElement>(null),[blocked,setBlocked]=useState(false);
 useEffect(()=>{const audio=ref.current;if(!audio)return;let active=true;audio.srcObject=stream;setBlocked(false);if(stream)void audio.play().catch(()=>{if(active)setBlocked(true)});return()=>{active=false;audio.srcObject=null;};},[stream]);
 return <><audio ref={ref} autoPlay aria-hidden="true"/>{blocked&&<button class="ghost" onClick={()=>{void ref.current?.play().then(()=>setBlocked(false)).catch(()=>setBlocked(true));}}>Включить звук собеседника</button>}</>;
}
// Personal calls exchange a single SDP, without trickle ICE. Wait for complete
// gathering where possible, but a slow ICE server must not discard usable routes.
export async function gather(pc:RTCPeerConnection){
 const candidates=()=>pc.localDescription?.sdp.match(/^a=candidate:.+ typ (?:host|relay|srflx|prflx)\b.*$/gm)??[];
 const ready=()=>{
  if(pc.signalingState==="closed"||pc.connectionState==="closed")throw new CallError("Вызов отменён.");
  if(!candidates().length)throw new CallError("Не удалось найти путь для звонка. Проверьте подключение к интернету и повторите вызов.");
 };
 if(pc.iceGatheringState==="complete"){ready();return;}
 await new Promise<void>((resolve,reject)=>{
  let grace:number|undefined;
  const done=()=>{
   clearTimeout(deadline);clearTimeout(grace);
   pc.removeEventListener("icegatheringstatechange",change);
   pc.removeEventListener("icecandidate",candidate);
   pc.removeEventListener("signalingstatechange",change);
   try{ready();resolve();}catch(e){reject(e);}
  };
  const change=()=>{
   if(pc.iceGatheringState==="complete"||pc.signalingState==="closed"){done();return;}
   // Once a relay is available allow other media sections to catch up.
   if(grace===undefined&&candidates().some(c=>c.includes(" typ relay")))grace=window.setTimeout(done,1200);
  };
  const candidate=(event:RTCPeerConnectionIceEvent)=>{if(event.candidate===null)done();else change();};
  const deadline=window.setTimeout(done,15000);
  pc.addEventListener("icegatheringstatechange",change);
  pc.addEventListener("icecandidate",candidate);
  pc.addEventListener("signalingstatechange",change);
  change();
 });
}

export function CallManager(){
 const [call,setCall]=useState<Call|null>(null),[local,setLocal]=useState<MediaStream|null>(null),[remote,setRemote]=useState<MediaStream|null>(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[connection,setConnection]=useState(""),[muted,setMuted]=useState(false),[camera,setCamera]=useState(true);
 const [signalError,setSignalError]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const visible=!!call||busy||!!error;
 useEffect(()=>{if(visible&&!dialog.current?.open)dialog.current?.showModal();},[visible]);
 const current=useRef<Call|null>(null),pc=useRef<RTCPeerConnection|null>(null),stream=useRef<MediaStream|null>(null),working=useRef(false),generation=useRef(0),connectTimer=useRef<number>(),lastBeat=useRef(0);
 function update(c:Call|null){current.current=c;setCall(c);}
 function cleanup(){generation.current++;clearTimeout(connectTimer.current);const rtc=pc.current;pc.current=null;if(rtc){rtc.onconnectionstatechange=null;rtc.ontrack=null;rtc.close();}stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;setLocal(null);setRemote(null);setConnection("");setMuted(false);setCamera(true);setSignalError(false);lastBeat.current=0;working.current=false;setBusy(false);}
 async function end(action="end",keepError=false){
  if(!keepError)setError(null);
  const c=current.current;cleanup();update(null);const gen=generation.current;if(c)try{await post(`/calls/${c.id}/action`,{action});}catch{if(gen===generation.current&&!current.current&&!keepError)setError(new CallError("Звонок на этом устройстве завершён. Не удалось сообщить об этом серверу."));}window.dispatchEvent(new Event("calls-changed"));
 }
 async function prepare(video:boolean){
  if(!navigator.mediaDevices?.getUserMedia||!window.RTCPeerConnection)throw new CallError("Для звонков откройте socialnet по HTTPS или на localhost в современном браузере.");
  const gen=generation.current;
  const config=await get<{ice_servers:RTCIceServer[]}>("/calls/config");
  if(gen!==generation.current)throw new CallError("Вызов отменён");
  const media=await navigator.mediaDevices.getUserMedia({audio:true,video});
  if(gen!==generation.current){media.getTracks().forEach(t=>t.stop());throw new CallError("Вызов отменён");}
  stream.current=media;setLocal(media);
  const rtc=new RTCPeerConnection({iceServers:config.ice_servers});pc.current=rtc;
  media.getTracks().forEach(t=>rtc.addTrack(t,media));
  rtc.ontrack=e=>{if(pc.current===rtc)setRemote(e.streams[0]||new MediaStream([e.track]));};
  rtc.onconnectionstatechange=()=>{if(pc.current!==rtc)return;setConnection(rtc.connectionState);if(rtc.connectionState==="connected")clearTimeout(connectTimer.current);if(rtc.connectionState==="failed"){setError(new CallError("Соединение прервано. Проверьте сеть; для разных сетей может понадобиться TURN."));void end("end",true);}};
  return rtc;
 }
 function connectionDeadline(){clearTimeout(connectTimer.current);connectTimer.current=window.setTimeout(()=>{if(pc.current?.connectionState!=="connected"){setError(new CallError("Собеседник принял вызов, но медиасоединение не установлено."));void end("end",true);}},45000);}
 async function initiate(peer:UserCard,video:boolean){
  if(current.current||working.current){setError(new CallError("Сначала завершите текущий вызов."));return;}
  working.current=true;setBusy(true);setError(null);
  const gen=generation.current;
  let createdID:number|undefined;
  try{const rtc=await prepare(video);await rtc.setLocalDescription(await rtc.createOffer());await gather(rtc);if(gen!==generation.current)return;
   const created=await post<{id:number}>(`/users/${peer.id}/calls`,{video,offer:rtc.localDescription!.sdp});
   createdID=created.id;
   if(gen!==generation.current){await post(`/calls/${created.id}/action`,{action:"end"});return;}
   const detail=await get<Call>(`/calls/${created.id}`);if(gen===generation.current)update(detail);
  }catch(e){if(createdID)void post(`/calls/${createdID}/action`,{action:"end"}).catch(()=>{});if(gen===generation.current){setError(e);cleanup();}}finally{if(gen===generation.current){working.current=false;setBusy(false);}}
 }
 async function accept(){
  const c=current.current;if(!c||working.current)return;working.current=true;setBusy(true);setError(null);const gen=generation.current;
  try{const detail=await get<Call>(`/calls/${c.id}`);if(gen!==generation.current)return;if(!detail.offer)throw new CallError("Вызов уже завершён.");const rtc=await prepare(c.video);await rtc.setRemoteDescription({type:"offer",sdp:detail.offer});await rtc.setLocalDescription(await rtc.createAnswer());await gather(rtc);if(gen!==generation.current)return;await post(`/calls/${c.id}/action`,{action:"answer",answer:rtc.localDescription!.sdp});if(gen!==generation.current)return;update({...c,status:"active"});connectionDeadline();}
  catch(e){if(gen===generation.current){setError(e);cleanup();}}finally{if(gen===generation.current){working.current=false;setBusy(false);}}
 }
 useEffect(()=>{
  let stopped=false,polling=false;
  const poll=async()=>{if(stopped||polling)return;polling=true;const gen=generation.current,c=current.current;try{
   if(c){const fresh=await get<Call>(`/calls/${c.id}`);if(stopped||gen!==generation.current||current.current?.id!==c.id)return;
    if(!live(fresh)){setError(null);cleanup();update(null);window.dispatchEvent(new Event("calls-changed"));return;}
    if(fresh.status==="active"&&!pc.current&&!working.current){cleanup();update(null);return;}
    update(fresh);
    if(fresh.status==="active"&&pc.current){if(fresh.caller_id===me()?.id&&fresh.answer&&!pc.current.remoteDescription){await pc.current.setRemoteDescription({type:"answer",sdp:fresh.answer});if(gen!==generation.current||stopped)return;connectionDeadline();}
     if(Date.now()-lastBeat.current>10000){await post(`/calls/${fresh.id}/action`,{action:"heartbeat"});if(gen!==generation.current)return;lastBeat.current=Date.now();}}
   }else if(!working.current){const list=await get<Page<Call>>("/calls");if(stopped||gen!==generation.current||current.current||working.current)return;const incoming=list.items.find(x=>x.status==="ringing"&&x.callee_id===me()?.id);if(incoming)update(incoming);}
   if(!stopped&&gen===generation.current)setSignalError(false);
  }catch(e){if(!stopped&&gen===generation.current&&c&&current.current?.id===c.id){const status=(e as {status?:number}).status;if(status===401||status===403||status===404){cleanup();update(null);setError(new CallError(status===401?"Сеанс завершён. Войдите снова, чтобы позвонить.":status===403?"Доступ к звонку прекращён. Микрофон и камера выключены.":"Звонок больше недоступен."));}else setSignalError(true);}}finally{polling=false;}};
  const handler=(e:Event)=>{const d=(e as CustomEvent).detail;void initiate(d.peer,d.video);};window.addEventListener("socialnet-call",handler);
  const off=on("call",poll);const timer=setInterval(poll,2000);void poll();
  return()=>{stopped=true;clearInterval(timer);off();window.removeEventListener("socialnet-call",handler);const c=current.current,owned=!!pc.current;cleanup();if(c&&owned)void post(`/calls/${c.id}/action`,{action:"end"}).catch(()=>{});};
 },[]);
 if(!call&&!busy&&!error)return null;
 const incoming=!!call&&call.callee_id===me()?.id&&call.status==="ringing";
 return <dialog ref={dialog} class="call-overlay" aria-label="Звонок" onCancel={e=>{e.preventDefault();void end(incoming?"decline":"end");}}><div class={`call-window${call?.video&&!incoming?"":" call-window-audio"}`}>
  {call&&(!call.video||incoming)&&<div class="call-person"><Avatar user={call.peer} size={96}/></div>}
  <h2>{call?fullName(call.peer):busy?"Подготовка звонка":"Звонок завершён"}</h2><p role="status">{busy?"Подготовка микрофона и соединения…":incoming?"Входящий "+(call?.video?"видеозвонок":"аудиозвонок"):connection==="connected"?"Соединение установлено":connection==="disconnected"?"Восстанавливаем соединение…":call?.status==="active"?"Соединяем…":call?"Ожидание ответа…":"Микрофон и камера выключены"}</p>
  {error instanceof CallError?<ErrorNotice message={error.message}/>:<ErrorLine error={error}/>}{signalError&&<p class="call-network-notice" role="status">Не удаётся обновить статус звонка. Повторяем подключение к серверу…</p>}
  {call?.video&&!incoming?<div class="call-streams"><StreamVideo stream={remote}/>{local&&<StreamVideo stream={local} muted/>}</div>:remote&&<StreamAudio stream={remote}/>}
  <div class="call-controls">{incoming&&<button class="primary" disabled={busy} onClick={accept}>Принять</button>}{local&&<><button class="ghost" aria-pressed={muted} onClick={()=>{stream.current?.getAudioTracks().forEach(t=>t.enabled=muted);setMuted(!muted);}}>{muted?"Включить микрофон":"Выключить микрофон"}</button>{call?.video&&<button class="ghost" aria-pressed={!camera} onClick={()=>{stream.current?.getVideoTracks().forEach(t=>t.enabled=!camera);setCamera(!camera);}}>{camera?"Выключить камеру":"Включить камеру"}</button>}</>}
  <button class="call-end" onClick={()=>void end(incoming?"decline":"end")}>{incoming?"Отклонить":call||busy?"Завершить":"Закрыть"}</button></div>
 </div></dialog>;
}

export function CallsPage(){
 const history=useLoad(()=>get<Page<Call>>("/calls"),[]),config=useLoad(()=>get<{relay_configured:boolean}>("/calls/config"),[]);
 const [filter,setFilter]=useState("all"),[q,setQ]=useState(""),[people,setPeople]=useState<UserCard[]>([]),[error,setError]=useState<unknown>(null),[loading,setLoading]=useState(false);
 useEffect(()=>{const fn=()=>history.reload();window.addEventListener("calls-changed",fn);const off=on("call",fn);return()=>{window.removeEventListener("calls-changed",fn);off();};},[]);
 useEffect(()=>{let active=true;setPeople([]);if(q.trim().length<2)return;const timer=setTimeout(()=>get<{items:UserCard[]}>(`/search?type=users&q=${encodeURIComponent(q.trim())}`).then(r=>{if(active)setPeople(r.items.filter(u=>u.id!==me()?.id));},e=>{if(active)setError(e);}),300);return()=>{active=false;clearTimeout(timer);};},[q]);
 async function more(){if(!history.data?.next_cursor||loading)return;setLoading(true);try{const page=await get<Page<Call>>(`/calls?before=${history.data.next_cursor}`);history.set({items:[...history.data.items,...page.items],next_cursor:page.next_cursor});}catch(e){setError(e);}finally{setLoading(false);}}
 return <section class="calls-page"><CallRoomsCard/><header class="library-panel"><h1>Звонки</h1><p>Личные аудио- и видеозвонки в socialnet</p><label>Кому позвонить?<input type="search" aria-label="Поиск собеседника" placeholder="Имя или username, от 2 символов" maxLength={64} value={q} onInput={e=>setQ(e.currentTarget.value)}/></label>{people.map(u=><div class="call-history-row"><Avatar user={u}/><a href={`/u/${u.username}`}>{fullName(u)}</a><button class="ghost" onClick={()=>startCall(u)}>Позвонить</button><button class="ghost" onClick={()=>startCall(u,true)}>Видео</button></div>)}{config.data&&!config.data.relay_configured&&<p class="muted">TURN-сервер не настроен. Соединение между разными сетями может быть недоступно.</p>}</header>
 <div class="library-panel"><div class="stats-toolbar"><h2>История звонков</h2><select aria-label="Фильтр звонков" value={filter} onChange={e=>setFilter(e.currentTarget.value)}><option value="all">Все</option><option value="active">Активные</option><option value="missed">Пропущенные</option></select><button class="ghost" onClick={async()=>{if(!confirm("Очистить историю завершённых звонков только у вас?"))return;try{await api("DELETE","/calls/history");history.reload();}catch(e){setError(e);}}}>Очистить историю</button></div>
 <ErrorLine error={error||history.error}/>{!history.data?<Loading/>:<>{history.data.items.filter(c=>filter==="all"||(filter==="active"?live(c):c.status==="missed"&&c.callee_id===me()?.id)).map(c=><div class="call-history-row" key={c.id}><Avatar user={c.peer}/><div><a href={`/u/${c.peer.username}`}>{fullName(c.peer)}</a><p class={c.status==="missed"?"call-missed":"muted"}>{c.caller_id===me()?.id?"↗":"↙"} {labels[c.status]} · <Time iso={c.created_at}/></p></div><button class="ghost" aria-label={`Позвонить ${fullName(c.peer)}`} onClick={()=>startCall(c.peer)}>☎</button><button class="ghost" aria-label={`Видеозвонок ${fullName(c.peer)}`} onClick={()=>startCall(c.peer,true)}>Видео</button></div>)}{!history.data.items.length&&<p class="empty">Звонков пока нет. Найдите собеседника или позвоните из диалога.</p>}{history.data.next_cursor&&<button class="ghost" disabled={loading} onClick={more}>Показать ещё</button>}</>}
 </div></section>;
}
