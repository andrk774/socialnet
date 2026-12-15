import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";

// The Browser Translation API runs on the user's device. No message text is
// sent to a third-party API or cached outside this chat.
interface LocalTranslator { translate(text:string):Promise<string>; destroy():void }
interface Detector {detect(text:string):Promise<Array<{detectedLanguage:string;confidence:number}>>;destroy():void}
type Pair={source:string;translator:LocalTranslator;detector:Detector};
const engines=globalThis as unknown as {
  Translator?:{create(options:{sourceLanguage:string;targetLanguage:string}):Promise<LocalTranslator>};
  LanguageDetector?:{create():Promise<Detector>};
};
const languages=[["en","Английский"],["uk","Украинский"],["de","Немецкий"],["es","Испанский"],["fr","Французский"],["it","Итальянский"],["pt","Португальский"],["zh","Китайский"],["tr","Турецкий"]];
export function useChatTranslator(){
  const [pair,setPair]=useState<Pair>(),[source,setSource]=useState("en");
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const live=useRef(true);
  useEffect(()=>()=>{live.current=false},[]);
  useEffect(()=>()=>{pair?.translator.destroy();pair?.detector.destroy()},[pair]);
  async function start(){
    if(!engines.Translator||!engines.LanguageDetector||busy)return;
    setBusy(true);setError(false);
    const [t,d]=await Promise.allSettled([
      engines.Translator.create({sourceLanguage:source,targetLanguage:"ru"}),
      engines.LanguageDetector.create()
    ]);
    if(live.current&&t.status==="fulfilled"&&d.status==="fulfilled"){
      setPair({source,translator:t.value,detector:d.value});
    }else{
      if(t.status==="fulfilled")t.value.destroy();
      if(d.status==="fulfilled")d.value.destroy();
      if(live.current)setError(true);
    }
    if(live.current)setBusy(false);
  }
  const panel=<section class="chat-settings-card">
    <h3>Автоперевод на русский</h3>
    {!engines.Translator||!engines.LanguageDetector?<p>Этот браузер не поддерживает перевод на устройстве. Попробуйте актуальную версию Chrome для компьютера.</p>:<div>
      <p>Браузер определяет язык входящих сообщений и переводит их на устройстве, пока чат открыт. При первом включении может понадобиться загрузка языковой модели.</p>
      <label>Язык оригинала<select disabled={busy||!!pair} value={source} onChange={e=>setSource(e.currentTarget.value)}>
        {languages.map(([code,title])=><option key={code} value={code}>{title}</option>)}
      </select></label>
      {error&&<p role="alert">Не удалось запустить перевод для выбранной пары языков.</p>}
      <button type="button" disabled={busy} onClick={()=>pair?setPair(undefined):void start()}>{busy?"Подготовка…":pair?"Выключить перевод":"Включить перевод"}</button>
    </div>}
  </section>;
  return {pair,panel};
}
export function Translation({body,pair}:{body:string;pair:Pair}){
  const [text,setText]=useState("");
  useEffect(()=>{
    let live=true;
    setText("");
    void pair.detector.detect(body).then(async ([first])=>{
      if(!live||!first||first.confidence<0.55||first.detectedLanguage.split("-")[0]!==pair.source)return;
      const translated=await pair.translator.translate(body);
      if(live)setText(translated);
    }).catch(()=>{if(live)setText("Перевод временно недоступен.")});
    return ()=>{live=false};
  },[body,pair]);
  return text?<div class="chat-translation"><small>Перевод на устройстве</small><p>{text}</p></div>:null;
}
