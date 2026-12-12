import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { post, saveFile } from "./api.js";
import { ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

interface Results {answer:string;sources:{kind:string;url:string;text:string}[]}
export function CommunityAnswers({id}:{id:number}){
  useLocale();
  const [query,setQuery]=useState(""),[ai,setAI]=useState(false);
  const [result,setResult]=useState<Results|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  async function find(){
    if(busy)return;
    setBusy(true);setError(null);setResult(null);
    try{setResult(await post<Results>(`/communities/${id}/answers`,{query,ai}));}
    catch(e){setError(e);}finally{setBusy(false);}
  }
  return <details class="card">
    <summary>{t("answers.title")}</summary>
    <form class="stack" onSubmit={e=>{e.preventDefault();void find();}}>
      <input type="search" required minLength={2} maxLength={300} value={query} disabled={busy} placeholder={t("answers.question")} onInput={e=>{setQuery(e.currentTarget.value);setResult(null);}}/>
      <label><input type="checkbox" checked={ai} disabled={busy} onChange={e=>{setAI(e.currentTarget.checked);setResult(null);}}/> {t("answers.consent")}</label>
      <button disabled={busy} class="primary">{t("answers.find")}</button>
    </form>
    <ErrorLine error={error}/>
    {result&&<section aria-live="polite">
      {result.answer?<p>{result.answer}</p>:(ai||!result.sources.length)&&<p>{t("answers.none")}</p>}
      {result.sources.map((src,i)=><article key={src.url+i}>
        {src.kind==="document"?<button class="link" onClick={()=>void saveFile(src.url,src.text.split("\n")[0]).catch(setError)}>{t("answers.document")}</button>:
          <a href={src.url} target="_blank" rel="noopener">{t("answers."+src.kind)}</a>}
        <blockquote>{src.text}</blockquote>
      </article>)}
    </section>}
  </details>;
}
