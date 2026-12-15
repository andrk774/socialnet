import { h, Fragment, RefObject } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put, del } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { duration } from "./ui.js";
import type { Track } from "./music.js";

interface Friend { id:number; name:string }
interface Snapshot { tracks:Track[]; index:number; position_ms:number; playing:boolean }
interface Saved extends Snapshot { revision:string; sharing:boolean }
interface Overview { state:Saved|null; friends:Friend[] }
interface Live { track:Track; position_ms:number; playing:boolean }
interface Props {
  audio:RefObject<HTMLAudioElement>; queue:Track[]; position:number; active:boolean;
  restore:(state:Snapshot)=>void;
}
type Session = {kind:"source"; revision:string; sharing:boolean} | {kind:"guest"; friend:Friend; expected:Live};
const path="/music/listen";

function snapshot(p:Props):Snapshot|null {
  const audio=p.audio.current;
  if(!p.queue[p.position] || !audio)return null;
  const start=Math.max(0,p.position-50);
  return {tracks:p.queue.slice(start,start+200),index:p.position-start,
    position_ms:Math.max(0,Math.round(audio.currentTime*1000)),playing:!audio.paused&&!audio.ended};
}
function save(v:Snapshot,sharing:boolean,revision?:string){
  return put<{revision:string}>(path,{ids:v.tracks.map(t=>t.id), index:v.index,
    position_ms:v.position_ms,playing:v.playing,sharing,revision});
}
function errorText(e:unknown) {
  if(e instanceof ApiError){
    if(e.status===409)return "Синхронизация перешла на другое устройство или была выключена.";
    if(e.status===403)return "Для совместного прослушивания откройте друзьям профиль и статус онлайн.";
    if(e.status===404)return "Трек или сеанс больше недоступен.";
  }
  return "Не удалось синхронизировать музыку. Проверьте соединение.";
}

export function ListenControls(props:Props){
  const latest=useRef(props);latest.current=props;
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
  const [data,setData]=useState<Overview|null>(null),[message,setMessage]=useState("");
  const [session,setSession]=useState<Session|null>(null);
  const generation=useRef(0),working=useRef(false);
  function end(text=""){
    generation.current++;setSession(null);setMessage(text);setBusy(false);
  }
  // Never restart sharing automatically after the page goes into the background.
  useEffect(()=>{
    const hide=()=>{if(document.hidden){end();setOpen(false);setData(null)}};
    document.addEventListener("visibilitychange",hide);
    return ()=>{generation.current++;document.removeEventListener("visibilitychange",hide)};
  },[]);
  useEffect(()=>{if(!props.active)setOpen(false)},[props.active]);

  function follow(v:Live,first=false){
    const p=latest.current, audio=p.audio.current;
    if(first||!audio||p.queue[p.position]?.id!==v.track.id){
      p.restore({tracks:[v.track],index:0,position_ms:v.position_ms,playing:v.playing});
      return;
    }
    const drift=Math.abs(audio.currentTime-v.position_ms/1000);
    if(audio.readyState>0 && drift>(v.playing?1.25:0.2))audio.currentTime=v.position_ms/1000;
    if(!v.playing)audio.pause();
    else if(audio.paused&&!audio.ended)void audio.play().catch(()=>end("Нажмите воспроизведение и подключитесь снова."));
  }

  useEffect(()=>{
    if(!session)return;
    const live=session;
    let lastTime=performance.now(),last=snapshot(latest.current);
    const tick=async()=>{
      if(working.current||document.hidden)return;
      const seq=generation.current;
      const value=snapshot(latest.current);
      if(live.kind==="source"){
        if(!value){end();return}
        const elapsed=performance.now()-lastTime;
        const expected=(last?.position_ms??0)+(last?.playing?elapsed:0);
        if(last&&last.tracks[last.index].id===value.tracks[value.index].id&&last.playing===value.playing&&
            Math.abs(expected-value.position_ms)<1250&&last.index===value.index&&last.tracks.length===value.tracks.length&&
            last.tracks.every((t,i)=>t.id===value.tracks[i].id)&&
            (elapsed<6000||(!live.sharing&&!value.playing)))return;
      }
      working.current=true;
      try{
        if(live.kind==="source"&&value){
          last=value;lastTime=performance.now();
          live.revision=(await save(value,live.sharing,live.revision)).revision;
        }else if(live.kind==="guest"){
          const v=await get<Live>(path+"/"+live.friend.id);
          if(seq!==generation.current)return;
          const p=latest.current, audio=p.audio.current;
          if(p.queue[p.position]?.id!==live.expected.track.id || (live.expected.playing&&audio?.paused&&!audio.ended)){
            end("Совместное прослушивание остановлено.");return;
          }
          follow(v);live.expected=v;
        }
      }catch(e){
        if(seq!==generation.current)return;
        if(live.kind==="guest"||(e instanceof ApiError&&e.status===409))latest.current.audio.current?.pause();
        end(errorText(e));
      }finally{working.current=false}
    };
    const timer=window.setInterval(()=>void tick(),live.kind==="guest"?2500:1000);
    return ()=>window.clearInterval(timer);
  },[session]);

  async function run(action:"refresh"|"sync"|"share"|"resume"|"stop"|"clear"|Friend){
    if(busy||document.hidden)return;
    const seq=++generation.current;
    setBusy(true);setMessage("");
    try{
      // A stop must use the last acknowledged revision, including an in-flight heartbeat.
      while(working.current && seq===generation.current)await new Promise(resolve=>setTimeout(resolve,80));
      if(seq!==generation.current)return;
      working.current=true;
      if(action==="refresh"){
        const next=await get<Overview>(path);
        if(seq===generation.current)setData(next);
        return;
      }
      if(action==="clear"){
        await del(path);
        if(seq===generation.current){setData(old=>old&&{...old,state:null});end("Сохранённая очередь удалена.")}
        return;
      }
      if(action==="stop"){
        const v=snapshot(latest.current);
        if(session?.kind==="source"&&v)await save({...v,playing:false},false,session.revision);
        if(session?.kind==="guest")latest.current.audio.current?.pause();
        if(seq===generation.current){setData(null);end("Синхронизация выключена.");setOpen(false)}
        return;
      }
      if(typeof action==="object"){
        const v=await get<Live>(path+"/"+action.id);
        if(seq!==generation.current)return;
        follow(v,true);setSession({kind:"guest",friend:action,expected:v});
      }else{
        const saved=action==="resume"?(await get<Overview>(path)).state:null;
        const v=action==="resume"?saved:snapshot(latest.current);
        if(!v||seq!==generation.current){if(!v)setMessage("Нет доступной очереди.");return}
        const sharing=action==="share";
        const {revision}=await save(v,sharing,saved?.revision);
        if(seq!==generation.current)return;
        if(saved)latest.current.restore(saved);
        setSession({kind:"source",revision,sharing});
      }
      setOpen(false);setData(null);
    }catch(e){if(seq===generation.current)end(errorText(e))}
    finally{working.current=false;if(seq===generation.current)setBusy(false)}
  }

  const saved=data?.state,track=saved?.tracks[saved.index];
  const label=session?.kind==="guest"?"Слушаем вместе · "+session.friend.name:
    session?.sharing?"В эфире для друзей":session?"Синхронизация включена":"Слушать вместе · Мои устройства";
  return <>
    <button type="button" class="link" aria-haspopup="dialog" disabled={busy} onClick={()=>{
      setOpen(true);if(!session)void run("refresh");
    }}>{label}</button>
    {!open&&message&&<small role="status">{message}</small>}
    {open&&<ChatDialog title="Музыка вместе" close={()=>setOpen(false)}>
      <div style={{display:"grid",gap:"12px"}}>
        {session?<><strong>{label}</strong>
          <p class="muted">{session.kind==="guest"?"Ведущий выбирает треки. Пауза отключит вас от сеанса.":
            session.sharing?"Друзья видят текущий трек и могут слушать одновременно с вами.":"Очередь и позиция сохраняются только для вас."}</p>
          <button class="ghost" disabled={busy} onClick={()=>void run("stop")}>{session.kind==="guest"?"Выйти из сеанса":"Отключить синхронизацию"}</button>
        </>:<>
          <strong>Мои устройства</strong>
          <small>Сохраняйте позицию и до 200 треков, пока вкладка открыта на экране. На другом устройстве нажмите «Продолжить здесь».</small>
          {saved&&track&&<><span>{track.artist} — {track.title} · {duration(saved.position_ms/1000)}</span>
            <button class="primary" disabled={busy} onClick={()=>void run("resume")}>Продолжить здесь</button>
            <button class="link" disabled={busy} onClick={()=>{if(confirm("Удалить сохранённую очередь со всех устройств и остановить синхронизацию?"))void run("clear")}}>Удалить сохранение</button></>}
          <button class="ghost" disabled={busy||!props.queue.length} onClick={()=>void run("sync")}>Сохранять с этого устройства</button>
          <strong>Слушать вместе</strong>
          <small>Включите синхронизацию с друзьями, чтобы они видели текущий трек и могли подключиться. Очередь останется личной. Сеанс завершится при скрытии вкладки.</small>
          <button class="ghost" disabled={busy||!props.queue.length} onClick={()=>void run("share")}>Включить для друзей</button>
          {!props.queue.length&&<small class="muted">Сначала выберите трек в плеере.</small>}
          {data?.friends.map(f=><button key={f.id} class="ghost" disabled={busy} onClick={()=>void run(f)}>Слушать с другом · {f.name}</button>)}
          {data&&!data.friends.length&&<small class="muted">Сейчас никто из друзей не ведёт сеанс.</small>}
          <button class="link" disabled={busy} onClick={()=>void run("refresh")}>Обновить</button>
        </>}
        {(busy||message)&&<small role="status">{busy?"Подключаемся…":message}</small>}
      </div>
    </ChatDialog>}
  </>;
}
