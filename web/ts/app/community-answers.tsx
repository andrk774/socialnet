import { h, Fragment } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, post, saveFile } from "./api.js";
import { ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

interface Results {metrics?:{quote_verified:boolean;estimated_usd?:number;reserved_microusd:number;latency_ms:number;chunks:number;skipped:number};answer:string;sources:{kind:string;url:string;text:string}[]}
export function CommunityAnswers({id}:{id:number}){
  useLocale();
  const [status,setStatus]=useState<{community_search?:boolean;community_ai?:boolean}>({});
  useEffect(()=>{void get<typeof status>("/ai/status").then(setStatus).catch(()=>{});},[]);
  const [query,setQuery]=useState(""),[ai,setAI]=useState(false);
  const [result,setResult]=useState<Results|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const [trip,setTrip]=useState<{name:string;data:Results}[]>([]);
  async function plan(){
    if(busy)return;
    setBusy(true);setTrip([]);setResult(null);setError(null);
    try{
      const parts=[];
      for(const name of ["route","gear","rules"]){
        const data=await post<Results>(`/communities/${id}/answers`,{query:(query.trim().slice(0,200)+" "+t("answers."+name)).trim(),ai:false});
        const topic={route:/маршрут|старт|троп|трек|путь|route|trail|start|hike/iu,gear:/снаряж|взять|палатк|рюкза|вещи|экипиров|equipment|pack|gear|tent/iu,rules:/правил|безопас|регламент|запрет|rules|safety|policy/iu}[name as "route"|"gear"|"rules"];
        data.sources=data.sources.filter(s=>topic.test(s.text));
        parts.push({name,data});
      }
      setTrip(parts);
    }catch(e){setError(e);}finally{setBusy(false);}
  }
  async function find(){
    if(busy)return;
    setTrip([]);setBusy(true);setError(null);setResult(null);
    try{setResult(await post<Results>(`/communities/${id}/answers`,{query,ai}));}
    catch(e){setError(e);}finally{setBusy(false);}
  }
  if(status.community_search===false)return null;
  return <details class="card">
    <summary>{t("answers.title")}</summary>
    <form class="stack" onSubmit={e=>{e.preventDefault();void find();}}>
      <input type="search" required minLength={2} maxLength={300} value={query} disabled={busy} placeholder={t("answers.question")} onInput={e=>{setQuery(e.currentTarget.value);setResult(null);setTrip([]);}}/>
      {status.community_ai&&<label><input type="checkbox" checked={ai} disabled={busy} onChange={e=>{setAI(e.currentTarget.checked);setResult(null);setTrip([]);}}/> {t("answers.consent")}</label>}
      <button disabled={busy} class="primary">{t("answers.find")}</button>
      <button type="button" disabled={busy} onClick={()=>void plan()}>{t("answers.trip")}</button>
    </form>
    {trip.length>0&&<section aria-live="polite"><p>{t("answers.hint")}</p>{trip.map(({name,data})=><section><h3>{t("answers."+name)}</h3>{!data.sources.length&&<p>{t("answers.none")}</p>}{data.sources.slice(0,3).map(src=><article>{src.kind==="document"?<button onClick={()=>void saveFile(src.url,src.text.split("\n")[0]).catch(setError)}>{t("answers.document")}</button>:<a href={src.url} target="_blank" rel="noopener">{t("answers."+src.kind)}</a>}{name==="gear"?<label><input type="checkbox"/> {src.text}</label>:<blockquote>{src.text}</blockquote>}</article>)}</section>)}</section>}
    <ErrorLine error={error}/>
    {result&&<section aria-live="polite">
      {result.answer?<p>{result.answer}</p>:(ai||!result.sources.length)&&<p>{t("answers.none")}</p>}
      {result.metrics&&<small>{t("answers.chunks")} {result.metrics.chunks} · {t("answers.timing")} {result.metrics.latency_ms} · {t("answers.budget")} {result.metrics.reserved_microusd/1e6}
      {result.metrics.estimated_usd!=null&&<> · {t("answers.estimate")} {result.metrics.estimated_usd.toFixed(7)}</>}
      {result.metrics.skipped>0&&<> · {t("answers.skipped")} {result.metrics.skipped}</>}
      {result.metrics.quote_verified&&<> · {t("answers.quote")}</>}</small>}
      {result.sources.map((src,i)=><article key={src.url+i}>
        {src.kind==="document"?<button class="link" onClick={()=>void saveFile(src.url,src.text.split("\n")[0]).catch(setError)}>{t("answers.document")}</button>:
          <a href={src.url} target="_blank" rel="noopener">{t("answers."+src.kind)}</a>}
        <blockquote>{src.text}</blockquote>
      </article>)}
    </section>}
  </details>;
}
