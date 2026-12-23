import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, Message, api, get, put } from "./api.js";
import { on } from "./realtime.js";
import { ErrorLine } from "./ui.js";
import { useLocale } from "./i18n.js";

interface LocalTranslator { translate(text:string):Promise<string>; destroy():void }
interface Detector {detect(text:string):Promise<Array<{detectedLanguage:string;confidence:number}>>;destroy():void}
type Pair={source:string;translator:LocalTranslator;detector:Detector};
const engines=globalThis as unknown as {
  Translator?:{create(options:{sourceLanguage:string;targetLanguage:string}):Promise<LocalTranslator>};
  LanguageDetector?:{create():Promise<Detector>};
};
const languages=[["ru","Русский"],["en","Английский"],["uk","Украинский"],["de","Немецкий"],["es","Испанский"],["fr","Французский"],["it","Итальянский"],["pt","Португальский"],["zh","Китайский"],["tr","Турецкий"]];

interface Permissions {available:boolean;consent:boolean}
function GatewaySettings({id,active,disabled,start,stop}:{id:number;active:boolean;disabled:boolean;start:()=>void;stop:()=>void}){
  const path=`/conversations/${id}/translation`;
  const [data,setData]=useState<Permissions>(),[error,setError]=useState<unknown>(),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const controller=new AbortController();
    void get<Permissions>(path,controller.signal).then(setData).catch(e=>{if(!controller.signal.aborted)setError(e)});
    return ()=>controller.abort();
  },[path]);
  async function toggle(){
    if(!data||busy)return;
    setBusy(true);setError(null);
    const consent=!data.consent;
    try{
      await put(path,{consent});
      setData({...data,consent});
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  if(!data?.available&&!data?.consent&&!active&&!error)return null;
  return <section class="chat-settings-card">
    <h3>Mango AI</h3>
    <ErrorLine error={error}/>
    {(data?.available||active)&&<div>
      <p>Пока чат открыт, Mango AI и его провайдер будут получать текст новых входящих сообщений с разрешения авторов. Язык определяется автоматически. История, вложения и сообщения со ссылками исключены.</p>
      <p class="muted">Каждый перевод расходует один из 30 текстовых запросов в сутки. Провайдер может взимать плату.</p>
      <button type="button" class="primary" disabled={disabled} onClick={active?stop:start}>{active?"Остановить перевод":"Разрешить и включить автоперевод"}</button>
    </div>}
    {data&&<div>
      <h4>Мои сообщения в этой беседе</h4>
      <p>Участники смогут передавать текст ваших новых сообщений в Mango AI и его провайдеру для перевода. Разрешение действует до отзыва. Уже отправленные данные отозвать нельзя.</p>
      <button type="button" disabled={busy} aria-pressed={data.consent} onClick={()=>void toggle()}>{data.consent?"Запретить перевод моих сообщений":"Разрешить перевод моих сообщений"}</button>
    </div>}
  </section>;
}

type Result={source:string;text:string};
export function useChatTranslator(id:number,self:number|undefined,disabled:boolean){
  const locale=useLocale();
  const [pair,setPair]=useState<Pair>(),[source,setSource]=useState(locale==="ru"?"en":"ru");
  const [target,setTarget]=useState<string>(locale),[gateway,setGateway]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(false);
  const [answers,setAnswers]=useState<Record<number,Result>>({}),[warning,setWarning]=useState("");
  const active=useRef<AbortController>();
  const localRequest=useRef(0);
  function stop(){
    localRequest.current++;active.current?.abort();
    setBusy(false);setPair(undefined);setGateway(false);setAnswers({});setWarning("");
  }
  useEffect(()=>{
    if(disabled)stop();
    return ()=>{localRequest.current++;active.current?.abort()};
  },[disabled,id,self]);
  useEffect(()=>()=>{pair?.translator.destroy();pair?.detector.destroy()},[pair]);
  async function start(){
    if(!engines.Translator||!engines.LanguageDetector||busy||source===target||disabled)return;
    const request=++localRequest.current;
    setBusy(true);setError(false);
    const [t,d]=await Promise.allSettled([
      engines.Translator.create({sourceLanguage:source,targetLanguage:target}),
      engines.LanguageDetector.create()
    ]);
    if(request===localRequest.current&&t.status==="fulfilled"&&d.status==="fulfilled"){
      setPair({source,translator:t.value,detector:d.value});
    }else{
      if(t.status==="fulfilled")t.value.destroy();
      if(d.status==="fulfilled")d.value.destroy();
      if(request===localRequest.current)setError(true);
    }
    if(request===localRequest.current)setBusy(false);
  }
  // Only new realtime events are eligible. History loading, searching or
  // rerendering a message must never start a paid request.
  useEffect(()=>{
    if(disabled||!gateway||!self)return;
    const controller=new AbortController();
    active.current=controller;
    const seen=new Set<number>();
    let queue=Promise.resolve();
    const remove=on("message",(m:Message)=>{
      if(controller.signal.aborted||document.hidden||m.conversation_id!==id||m.sender_id===self||m.kind!=="text"||m.encrypted||m.deleted_at||!m.body?.trim()||seen.has(m.id))return;
      const source=m.body;
      if(!/\p{L}/u.test(source)||/[a-z][a-z0-9+.-]*:\/\/|www\./i.test(source))return;
      seen.add(m.id);
      queue=queue.then(async()=>{
        if(controller.signal.aborted||document.hidden)return;
        try{
          const answer=await api<{text:string}>("POST",`/conversations/${id}/messages/${m.id}/translate`,{target,consent:true},true,controller.signal);
          if(!controller.signal.aborted&&answer.text.trim()!==source.trim()){
            setAnswers(old=>({...old,[m.id]:{source,text:answer.text}}));
          }
        }catch(e){
          if(controller.signal.aborted)return;
          if(e instanceof ApiError&&e.status===404){
            setAnswers(old=>({...old,[m.id]:{source,text:"Перевод недоступен. Автор мог не дать разрешения."}}));
            return;
          }
          controller.abort();setGateway(false);
          setWarning(e instanceof ApiError&&e.status===429?"Автоперевод остановлен. Проверьте лимит ИИ.":"Mango AI недоступен. Автоперевод остановлен.");
        }
      });
    });
    return ()=>{controller.abort();remove()};
  },[disabled,gateway,id,self,target]);
  const locked=busy||!!pair||gateway||disabled;
  const panel=<div class="chat-extensions">
    <label>Язык перевода<select disabled={locked} value={target} onChange={e=>{const value=e.currentTarget.value;if(value===source)setSource(target);setTarget(value);setAnswers({});setWarning("")}}>
      {languages.map(([code,title])=><option key={code} value={code}>{title}</option>)}
    </select></label>
    <section class="chat-settings-card">
      <h3>На устройстве</h3>
      {!engines.Translator||!engines.LanguageDetector?<p>Этот браузер не поддерживает перевод на устройстве. Попробуйте актуальную версию Chrome для компьютера.</p>:<div>
        <p>Браузер переводит входящие сообщения выбранного языка на устройстве, пока чат открыт. Может понадобиться загрузка языковой модели.</p>
        <label>Язык оригинала<select disabled={locked} value={source} onChange={e=>setSource(e.currentTarget.value)}>
          {languages.filter(([code])=>code!==target).map(([code,title])=><option key={code} value={code}>{title}</option>)}
        </select></label>
        {error&&<p role="alert">Не удалось запустить перевод для выбранной пары языков.</p>}
        <button type="button" disabled={busy||gateway||disabled} onClick={()=>pair?stop():void start()}>{busy?"Подготовка…":pair?"Выключить перевод":"Включить перевод"}</button>
      </div>}
    </section>
    <GatewaySettings key={id} id={id} active={gateway} disabled={busy||!!pair||disabled} start={()=>{setError(false);setWarning("");setGateway(true)}} stop={stop}/>
  </div>;
  const banner=!disabled&&(gateway||pair||warning)?<div class="chat-translation-status" role="status">
    <span>{warning||`Автоперевод · ${gateway?"Mango AI":"на устройстве"} · ${target.toUpperCase()}`}</span>
    <button type="button" class="link" onClick={stop}>{warning?"Закрыть":"Выключить"}</button>
  </div>:null;
  function translation(m:Message){
    if(disabled||!m.body||m.encrypted||m.deleted_at||m.sender_id===self||m.conversation_id!==id)return null;
    if(pair)return <LocalTranslation pair={pair} body={m.body}/>;
    const result=answers[m.id];
    return result?.source===m.body?<div class="chat-translation"><small>Перевод · Mango AI</small><p dir="auto">{result.text}</p></div>:null;
  }
  return {panel,banner,translation};
}

function LocalTranslation({body,pair}:{body:string;pair:Pair}){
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
  return text?<div class="chat-translation"><small>Перевод на устройстве</small><p dir="auto">{text}</p></div>:null;
}
