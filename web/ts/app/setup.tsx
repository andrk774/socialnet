import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";

type Check = {name:string; status:string; target?:string};
async function checks(mango:boolean,signal:AbortSignal):Promise<Check[]> {
 const rows:Promise<Check>[]=[];
 function read<T>(name:string,path:string,describe:(v:T)=>string,target?:string){
   rows.push(get<T>(path,signal).then(v=>({name,status:describe(v),target}))
     .catch(()=>({name,status:"unknown",target})));
 }
 read<{public_url:string;cookie_secure:boolean}>("site","/admin/site",s=>{
   const url=new URL(s.public_url);
   return url.protocol==="https:"&&s.cookie_secure?"https":"siteCheck";
 },"site");
 read<{host:string;sender:string;port:number;username:string;password_set:boolean}>("mail","/admin/smtp",
   s=>s.host&&s.port&&s.sender&&(!s.username||s.password_set)?"configured":"missing","mail");
 read<{enabled:boolean;turn_url:string;secret_set:boolean}>("calls","/admin/turn",
   s=>s.enabled&&s.turn_url&&s.secret_set?"configured":"missing","calls");
 read<{rag_mode:string;rag_local:boolean;mode:string;text_model:string;key_set:boolean}>("search","/admin/ai",s=>{
   if(s.rag_mode==="off")return "off";
   if(s.rag_local)return "local";
   if(s.mode==="off"||!s.text_model||!s.key_set)return "noModel";
   return s.mode==="gateway"?"gateway":"direct";
 },"search");
 if(mango)read<{providers:{id:string}[]}>("login","/auth/providers",
   s=>s.providers.some(p=>p.id==="mango")?"listed":"noLogin");
 return Promise.all(rows);
}

export function Setup(){
 useLocale();
 const [mode,setMode]=useState<"local"|"mango">("local");
 const [step,setStep]=useState(0);
 const [run,setRun]=useState(0);
 const [rows,setRows]=useState<Check[]>([]);
 useEffect(()=>{
   if(!run)return;
   const c=new AbortController();
   void checks(mode==="mango",c.signal).then(next=>{if(!c.signal.aborted)setRows(next)});
   return ()=>c.abort();
 },[mode,run]);
 function start(){setRows([]);setStep(0);setRun(n=>n+1)}
 const summary=step===rows.length;
 return <section class="music-panel" id="quick-setup">
  <h2>{t("setup.title")}</h2>
  <p>{t("setup.description")}</p>
  <div class="row">
   <label>{t("setup.plan")} <select value={mode} onChange={e=>{
     setMode(e.currentTarget.value==="mango"?"mango":"local");setRows([]);setRun(0);setStep(0)
   }}><option value="local">{t("setup.standalone")}</option><option value="mango">{t("setup.joined")}</option></select></label>
   <button type="button" onClick={start}>{t(run?"setup.refresh":"setup.start")}</button>
  </div>
  <p class="muted">{t(mode==="local"?"setup.localHelp":"setup.mangoHelp")}</p>
  <div aria-live="polite">{run>0&&(rows.length===0?t("setup.loading"):<div>
   <h3>{summary?t("setup.summary"):t("setup.progress",{step:step+1,total:rows.length})}</h3>
   {(summary?rows:[rows[step]]).map(row=><div key={row.name}>
    <strong>{t("setup."+row.name)}</strong>
    <p>{t("setup."+row.status)}</p>
    {row.target&&<button type="button" class="ghost" onClick={()=>{
     const el=document.getElementById("config-"+row.target);
     el?.scrollIntoView({block:"start"});el?.focus({preventScroll:true})
    }}>{t("setup.edit")}</button>}
   </div>)}
   <div class="row">
    <button type="button" class="ghost" disabled={!step} onClick={()=>setStep(step-1)}>{t("setup.back")}</button>
    {!summary&&<button type="button" onClick={()=>setStep(step+1)}>{t(step===rows.length-1?"setup.summary":"setup.next")}</button>}
   </div>
  </div>)}</div>
 </section>
}
