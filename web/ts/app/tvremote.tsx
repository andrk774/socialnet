import {h,Fragment,render} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {ApiError,post} from "./api.js";

type Target={element:()=>HTMLMediaElement|null|undefined;queue?:{url:string}[];position?:number};
type Status={confirmed:boolean;challenge:string;revision:number;applied:number;index:number;count:number;state:string;title:string;duration:number;position:number};
let controller="",active:HTMLDivElement|undefined;
let pending:{media:HTMLMediaElement;src:string;revision:number}|undefined;
let pin="";
const fromQR=location.hash.match(/^#tv=(\d{6})$/);
if(fromQR){
 pin=fromQR[1];
 history.replaceState(history.state,"",location.pathname+location.search);
 try{sessionStorage.setItem("tv-request",pin+"-"+Date.now())}catch{}
}
export function useTVLink(user?:number){
 useEffect(()=>{
  if(!user)return;
  try{
   const [code,when]=(sessionStorage.getItem("tv-request")||"").split("-");
   sessionStorage.removeItem("tv-request");
   if(/^\d{6}$/.test(code)&&Date.now()-Number(when)<300000)pin=code;
  }catch{}
  if(pin){showTV({element:()=>null},pin);pin=""}
  return ()=>{controller="";pending=undefined;dispose()};
 },[user]);
}
function dispose(){
 if(active){const box=active;active=undefined;render(null,box);box.remove()}
}
export function showTV(target:Target,code=""){
 dispose();
 active=document.createElement("div");document.body.appendChild(active);
 render(<TVRemote target={target} code={code}/>,active);
}
const clock=(ms:number)=>Math.floor(ms/60000)+":"+String(Math.floor(ms/1000)%60).padStart(2,"0");
function pathFor(value:string){
 const url=new URL(value,location.href);
 if(url.origin!==location.origin||url.search||url.hash||!/^\/(audio|video)\//.test(url.pathname))throw Error("Для передачи подходят только открытые файлы SocialNet.");
 return url.pathname;
}
function TVRemote({target,code}:{target:Target;code:string}){
 const ref=useRef<HTMLDialogElement>(null);
 const [digits,setDigits]=useState(code),[message,setMessage]=useState(""),[key,setKey]=useState(controller);
 const [busy,setBusy]=useState(false),[status,setStatus]=useState<Status|null>(null);
 const [drag,setDrag]=useState<number|null>(null);
 const media=target.element(),list=target.queue;
 const waiting=!!status&&status.applied!==status.revision;
 useEffect(()=>{ref.current?.showModal()},[]);
 function forget(){pending=undefined;controller="";setKey("");setStatus(null);setDigits("")}
 function failure(e:unknown){
  if(e instanceof ApiError&&e.status===404)forget();
  setMessage(e instanceof Error?e.message:"Проверьте соединение");
 }
 useEffect(()=>{
  if(!key||busy)return;
  let gone=false,timer=0;
  async function refresh(){
   try{
    const s=await post<Status>("/tv/control",{controller:key,action:"status"});
    if(gone)return;
    setStatus(s);setMessage("");
    if(pending&&s.applied>=pending.revision&&s.state==="playing"){
     if(pending.src===pending.media.currentSrc)pending.media.pause();
     pending=undefined;
    }
   }catch(e){if(!gone)failure(e)}
   if(!gone)timer=window.setTimeout(refresh,1300);
  }
  void refresh();return ()=>{gone=true;clearTimeout(timer)};
 },[key,busy]);
 async function send(action:string,value=0){
  if(busy)return;
  setBusy(true);setMessage("");
  try{
   if(action==="link"){
    const linked=await post<{controller:string;challenge:string}>("/tv/link",{code:digits});
    controller=linked.controller;setKey(controller);
    return;
   }
   const body:Record<string,unknown>={action,controller:key};
   if(action==="seek")body.position=value;
   if(action==="load"&&media){
    const single=list?.[target.position??0]?.url||media.querySelector<HTMLSourceElement>('source[type="video/mp4"]')?.src||media.currentSrc||media.src;
    body.paths=value&&list?list.map(item=>pathFor(item.url)):[pathFor(single)];
    body.index=value?target.position||0:0;body.position=Math.floor((media.currentTime||0)*1000);
   }
   const result=await post<Status>("/tv/control",body);
   if(action==="close"){forget();dispose();return}
   if(action==="load"&&media)pending={media,revision:result.revision,src:media.currentSrc};
   setStatus(result);
  }catch(e){failure(e)}finally{setBusy(false)}
 }
 return <dialog class="tv-remote" aria-label="SocialNet TV" ref={ref} onClose={dispose}>
  <div><header><strong>SocialNet TV</strong><button type="button" aria-label="Закрыть" class="ghost" onClick={dispose}>×</button></header>
  {!key?<form onSubmit={e=>{e.preventDefault();void send("link")}}>
   <p>Откройте <b>{location.host}/tv</b> на телевизоре. Введите код с экрана.</p>
   <input aria-label="Код с телевизора" inputMode="numeric" autoComplete="off" placeholder="000000" maxLength={6} value={digits} onInput={e=>setDigits(e.currentTarget.value.replace(/\D/g,"").slice(0,6))}/>
   <button disabled={busy||digits.length!==6}>Подключить</button></form>
  :!status?<p>Проверяем подключение…</p>:!status.confirmed?<><p>Сверьте цифры и подтвердите подключение пультом телевизора.</p><strong class="tv-challenge">{status.challenge}</strong></>:<>
   <p>{status.title||"Телевизор подключён"}</p>
   {status.count>0&&<>
    <small>{status.index+1} из {status.count} · {clock(drag??status.position)} / {clock(status.duration)}</small>
    <input type="range" aria-label="Перемотка на ТВ" min={0} max={status.duration} disabled={busy||waiting||!status.duration} value={drag??status.position} onInput={e=>setDrag(+e.currentTarget.value)} onChange={e=>{void send("seek",+e.currentTarget.value);setDrag(null)}}/>
    <div class="tv-buttons"><button class="ghost" aria-label="Предыдущий" disabled={busy||waiting||!status.index} onClick={()=>void send("previous")}>❮</button>
    <button disabled={busy||waiting} onClick={()=>void send(status.state==="playing"?"pause":"play")}>{status.state==="playing"?"Пауза":"Воспроизвести"}</button>
    <button class="ghost" aria-label="Следующий" disabled={busy||waiting||status.index+1>=status.count} onClick={()=>void send("next")}>❯</button></div>
    {status.state==="blocked"&&<p>Нажмите ОК на пульте для запуска.</p>}
    {status.state==="error"&&<p>Телевизор не смог открыть файл.</p>}
   </>}
   {media?<><button disabled={busy||waiting} onClick={()=>void send("load")}>Передать на ТВ</button>
    {list&&list.length>1&&<button class="ghost" disabled={busy||waiting} onClick={()=>void send("load",1)}>Вся очередь · {list.length}</button>}</>
    :<p>Закройте это окно и выберите «На ТВ по коду» в плеере.</p>}
  </>}
  {message&&<p role="alert">{message}</p>}
  {key&&<button class="ghost" disabled={busy} onClick={()=>void send("close")}>Отключить телевизор</button>}
  </div>
 </dialog>
}
