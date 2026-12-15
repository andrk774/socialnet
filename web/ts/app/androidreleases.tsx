import {h} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {ApiError,get,post,put,upload} from "./api.js";
import {translate as t,useLocale} from "./i18n.js";

type Channel="debug"|"release";
interface APK {
  versionCode:number; versionName:string; minSdk:number; size:number; sha256:string;
  signer:string; notes:string; channel:Channel;
}
interface Rollout {percent:number;revision:number;paused:boolean;reports:number;crashes:number}
interface Status {current:APK|null; draft:APK|null; ecosystem:boolean; rollout:Rollout|null}
const text=(key:string)=>t("apk."+key);
const errors=new Set(["apk_invalid","apk_signer","apk_stale","apk_channel","apk_notes","apk_busy","apk_version","apk_catalog","apk_storage","apk_space","apk_file","scan_limit","unsafe_file","scan_unavailable"]);
function reason(e:unknown){
  if(e instanceof ApiError&&errors.has(e.code))return text(e.code);
  return e instanceof ApiError?e.message:text("network");
}

function Summary({apk}:{apk:APK}){
  return <div class="apk-summary">
    <strong>{apk.versionName} ({apk.versionCode})</strong>
    <span>{(apk.size/1048576).toFixed(1)} {text("mb")} · Android API {apk.minSdk}+</span>
    {apk.notes&&<p>{apk.notes}</p>}
    <details><summary>{text("hashes")}</summary>
      <p>SHA-256</p><code>{apk.sha256}</code>
      {apk.signer&&<div><p>{text("cert")}</p><code>{apk.signer}</code></div>}
    </details>
  </div>;
}

function ChannelEditor({channel}:{channel:Channel}){
  const [info,setInfo]=useState<Status|null>(null);
  const [file,setFile]=useState<File|null>(null);
  const [notes,setNotes]=useState("");
  const en=useLocale()==="en";
  const [initial,startAt]=useState(100);
  const [percent,adjust]=useState(100);
  const [operation,op]=useState("");
  const [error,fail]=useState("");
  const [success,done]=useState("");
  const [reset,key]=useState(0);
  const base="/admin/android-releases/"+channel;
  const busy=!!operation;
  async function readStatus(){
    const next=await get<Status>(base);
    setInfo(next);
    adjust(next.rollout?.percent??100);
  }
  async function update(){
    if(!info?.current||!info.rollout||busy)return;
    const resume=info.rollout.paused;
    if(resume&&!window.confirm(en?"Start a new observation window and resume distribution?":"Начать новый период наблюдения и возобновить раздачу?"))return;
    op("saving");fail("");done("");
    try{
      await put(base+"/rollout",{sha256:info.current.sha256,percent,revision:info.rollout.revision,resume});
      await readStatus();
      done(en?"Distribution updated":"Настройки раздачи сохранены");
    }catch(e){fail(reason(e));}finally{op("");}
  }
  async function refresh(){
    op("loading");fail("");done("");
    try{await readStatus();}catch(e){fail(reason(e));}finally{op("");}
  }
  useEffect(()=>{void refresh();},[]);
  async function check(){
    if(!file||!info||busy)return;
    op("checking");fail("");done("");
    try{
      const draft=await upload<APK>(base+"/draft",file);
      setInfo({...info,draft});setFile(null);key(reset+1);setNotes("");
    }catch(e){fail(reason(e));}finally{op("");}
  }
  async function commit(discard:boolean){
    if(!info?.draft||busy)return;
    const draft=info.draft;
    if(!window.confirm(t(discard?"apk.confirmDiscard":"apk.confirmPublish",{channel:text(channel),version:draft.versionName,code:draft.versionCode})))return;
    op("saving");fail("");done("");
    try{
      const result=await post<{release:APK;published:boolean}>(base+"/publish",{sha256:draft.sha256,notes:notes.trim(),discard,percent:initial});
      setInfo({...info,current:result.published?result.release:info.current,draft:null,rollout:result.published?null:info.rollout});
      startAt(100);
      setNotes("");done(text(result.published?"published":"discarded"));
      if(result.published)await readStatus();
    }catch(e){fail(reason(e));}finally{op("");}
  }
  return <div class="apk-editor" aria-busy={busy}>
    <div class="apk-row"><strong>{info?.ecosystem?"Mango Store":"SocialNet"}</strong>
      <button type="button" class="ghost" disabled={busy} onClick={refresh}>{text("refresh")}</button></div>
    {info&&<div>
      <p class="muted">{text(info.ecosystem?"mango":"standalone")}</p>
      <h3>{text("live")}</h3>
      {info.current?<Summary apk={info.current}/>:<p>{text("none")}</p>}
      {info.rollout&&<section class="apk-rollout">
        <strong>{info.rollout.paused?(en?"Automatically paused":"Раздача остановлена автоматически"):
          (en?"Distribution":"Раздача")+" · "+info.rollout.percent+" %"}</strong>
        <span>{en?"Accounts with crashes in 24 hours":"Аккаунты со сбоями за 24 часа"} · {info.rollout.crashes} / {info.rollout.reports}</span>
        <p class="muted">{en?"At least 20 accounts must opt in. If 25% or more report crashes, manifests and APK downloads stop. Resume manually to reset the sample.":"При сбоях у 25 % и более из минимум 20 участников добровольной диагностики сервер останавливает выдачу обновления и скачивание APK. Возобновление вручную начнёт отсчёт заново."}</p>
        <label>{en?"Distribution share":"Доля устройств"} · {percent} %
          <input type="range" value={percent} min={info.rollout.paused?1:0} max={100} step={1} disabled={busy}
            onInput={e=>adjust(Number(e.currentTarget.value))}/>
        </label>
        <button type="button" class="ghost" disabled={busy||(info.rollout.paused?percent===0:percent===info.rollout.percent)} onClick={update}>
          {info.rollout.paused?(en?"Resume distribution":"Возобновить раздачу"):percent===0?(en?"Stop distribution":"Остановить раздачу"):(en?"Apply share":"Применить долю")}
        </button>
      </section>}
      {info.current&&!info.rollout&&info.ecosystem&&<p>{en?"Distribution is managed by the external catalog.":"Раздачей управляет внешний каталог."}</p>}
      {info.draft?<div class="apk-draft">
        <h3>{text("draft")}</h3>
        <Summary apk={info.draft}/>
        <label>{en?"Initial distribution":"Начальная доля устройств"} · {initial} %
          <input type="range" value={initial} min={0} max={100} step={1} disabled={busy} onInput={e=>startAt(Number(e.currentTarget.value))}/>
        </label>
        <p class="muted">{en?"0% stops downloads. At less than 100%, only compatible clients participate.":"При 0 % выдача остановлена. До 100 % обновление увидят только клиенты с поддержкой поэтапной раздачи."}</p>
        <label>{text("notes")}
          <textarea rows={3} value={notes} maxLength={280} disabled={busy} onInput={e=>setNotes(e.currentTarget.value)}/>
        </label>
        <div class="apk-row">
          <button type="button" class="primary" disabled={busy||!notes.trim()} onClick={()=>commit(false)}>{text("publish")}</button>
          <button type="button" class="ghost" disabled={busy} onClick={()=>commit(true)}>{text("discard")}</button>
        </div>
      </div>:<div class="apk-draft">
        <h3>{text("new")}</h3>
        <p>{text(info.current?"same":"first")}</p>
        <label class="apk-file">
          <span>{file?file.name:text("file")}</span>
          <input key={reset} type="file" accept=".apk,application/vnd.android.package-archive" aria-label={text("file")} disabled={busy}
          onChange={e=>{setFile(e.currentTarget.files?.[0]??null);fail("");done("");}}/>
        </label>
        <button type="button" class="primary" disabled={!file||busy} onClick={check}>{text("verify")}</button>
      </div>}
    </div>}
    {operation&&<div role="status"><progress/>{text(operation)}</div>}
    {success&&<p role="status">{success}</p>}
    {error&&<p class="error" role="alert">{error}</p>}
  </div>;
}

export function AndroidReleases(){
  const [channel,choose]=useState<Channel>("release");
  return <section class="card apk-admin" aria-label={text("title")}>
    <h2>{text("title")}</h2>
    <div class="apk-row" role="group" aria-label={text("channel")}>
      {(["release","debug"] as const).map(id=><button type="button" class={channel===id?"primary":"ghost"} aria-pressed={channel===id} onClick={()=>choose(id)}>{text(id)}</button>)}
    </div>
    <ChannelEditor key={channel} channel={channel}/>
  </section>;
}
