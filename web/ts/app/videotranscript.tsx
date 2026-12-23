import {LearnMedia} from "./learn-media.js";
import { localCaptions } from "./localcaptions.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";

type Cue = { from: number; text: string };
type Engine = { translate(text:string): Promise<string>; destroy(): void };
type Factory = { create(opts:{sourceLanguage:string;targetLanguage:string;signal:AbortSignal}):Promise<Engine> };
const sources = [["en","Английский"],["de","Немецкий"],["fr","Французский"],["es","Испанский"],["it","Итальянский"],["zh","Китайский"],["ja","Японский"],["tr","Турецкий"]];
type Props = {cues: Cue[]; duration:(n:number)=>string; seek?:(n:number)=>void};

export function VideoTranscript({cues,duration,seek}:Props) {
  const translator=(globalThis as unknown as {Translator?:Factory}).Translator;
  const [pack,setPack]=useState(false);
  useEffect(()=>{
    if(!("Worker" in window) || !("WebAssembly" in window))return;
    const ctl=new AbortController();
    void fetch("/static/language/available.json",{signal:ctl.signal,credentials:"omit"})
      .then(r=>r.ok?r.json():null).then(v=>{if(!ctl.signal.aborted)setPack(v?.en_ru===true)}).catch(()=>{});
    return ()=>ctl.abort();
  },[]);
  const [offline,chooseOffline]=useState(false);
  const [source,setSource]=useState("en");
  const usePack=pack && source==="en" && (offline || !translator);
  const [result,setResult]=useState<{cues:Cue[];lines:string[]}>();
  const [error,setError]=useState("");
  const [count,setCount]=useState<number|null>(null);
  const running=useRef<AbortController|null>(null);
  const translated=result?.cues===cues ? result.lines : null;
  function cancel(){
    running.current?.abort();
    running.current=null;
    setCount(null);
  }
  useEffect(()=>{
    setResult(undefined); setCount(null); setError("");
    return ()=>{ running.current?.abort(); running.current=null; };
  },[cues]);
  async function translate(){
    if ((!usePack && !translator) || running.current) return;
    const controller=new AbortController();
    const { signal }=controller;
    running.current=controller;
    setError(""); setCount(0);
    let engine: Engine|undefined;
    try {
      engine=usePack ? localCaptions(signal) : await translator!.create({sourceLanguage:source,targetLanguage:"ru",signal});
      const lines:string[]=[];
      const cache=new Map<string,string>();
      for(const cue of cues){
        if(signal.aborted)return;
        const text=cache.get(cue.text) ?? await engine.translate(cue.text);
        if(signal.aborted)return;
        if(!text.trim())throw Error();
        cache.set(cue.text,text);
        lines.push(text);
        if(lines.length%10===0)setCount(lines.length);
      }
      if(!signal.aborted)setResult({cues,lines});
    }catch{
      if(!signal.aborted)setError("Не удалось перевести. Проверьте язык и доступность языковой модели в браузере.");
    }finally{
      if(!signal.aborted)cancel();
      engine?.destroy();
    }
  }
  return <>
    {(translator || pack) && <div class="sn-local-translate">
      {translated ? <button type="button" class="sn-soft" onClick={()=>setResult(undefined)}>Показать оригинал</button> :
       count!==null ? <><span role="status">Перевод · {count} из {cues.length}</span><button type="button" class="sn-soft" onClick={cancel}>Отменить</button></> :
       <><select aria-label="Язык субтитров" value={source} onChange={e=>setSource(e.currentTarget.value)}>
         {sources.filter(([id])=>!!translator || id==="en").map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        {translator && pack && source==="en" && <label><input type="checkbox" checked={offline} onChange={e=>chooseOffline(e.currentTarget.checked)}/> Модель SocialNet</label>}
        <button type="button" class="sn-soft" onClick={translate}>Перевести на русский</button>
        <small>{usePack ? "При первом запуске загрузится около 130 МБ. Перевод выполняется на устройстве." : "Перевод на устройстве. Браузер может загрузить языковую модель."}</small></>}
      {error && <small role="status">{error}</small>}
    </div>}
    <LearnMedia source="видео" lines={cues} seek={seek}/>
    <div class="sn-transcript">{cues.map((c,i)=>
      <button key={i} type="button" class="sn-line" disabled={!seek} onClick={()=>seek?.(c.from)}>
        <time>{duration(Math.floor(c.from))}</time><span>{translated?.[i] || c.text}</span>
      </button>)}</div>
  </>;
}
