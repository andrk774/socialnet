import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useRef,useState} from '../vendor/preact/hooks.js';
import {ApiError,get,post} from './api.js';
import {ErrorLine} from './ui.js';
import {Capability,Turn as Message,deviceCapability,deviceReply,installed} from './ai-device.js';
import {offlineReply,offlineTasks} from './ai-offline.js';
import {PhotoPanel} from './ai-photo-panel.js';
import {MangoVoice} from './ai-voice.js';
const suggestions=[
 {title:'Публикация',prompt:'Помоги подготовить публикацию для SocialNet. Сначала уточни тему и аудиторию, затем предложи черновик без выдуманных фактов.'},
 {title:'Подпись к фото или клипу',prompt:'Помоги написать подпись к фото или клипу. Сначала попроси меня описать содержание: само изображение или видео тебе не передаётся.'},
 {title:'Анкета и заявка',prompt:'Помоги составить короткую анкету или форму заявки. Сначала уточни её цель и аудиторию, затем предложи вопросы и отметь, какие необязательны. Не запрашивай лишние персональные данные.'},
 {title:'Вопросы подписчикам',prompt:'Предложи пять доброжелательных вопросов подписчикам для обсуждения. Сначала уточни тему сообщества. Не проси раскрывать личные данные.'},
 {title:'Эмодзи-статус',prompt:'Помоги придумать короткий статус с одним эмодзи. Сначала уточни настроение или тему. Предложи пять вариантов, ничего не публикуй.'},
 {title:'Общие интересы',prompt:'Помоги придумать темы для общения по интересам, которые я сам перечислю. Сначала попроси список интересов. Не делай выводов о людях и не утверждай, что изучил их профили.'},
];
function contextFor(messages:Message[]):Message[]{
 const result:Message[]=[];let count=0;
 for(let i=messages.length-2;i>=0&&result.length<20;i-=2){
  const pair=messages.slice(i,i+2),size=pair.reduce((n,m)=>n+Array.from(m.content).length,0);
  if(count+size>24000||pair.some(m=>Array.from(m.content).length>12000))break;
  result.unshift(...pair);count+=size;
 }
 return result;
}

export function AIChatEntry(){
 const [cloud,setCloud]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();
  if(navigator.onLine) void get<{text:boolean}>('/ai/status',controller.signal).then(x=>{if(!controller.signal.aborted)setCloud(x.text)},()=>{});
  return ()=>controller.abort();
 },[]);
 return <a class={cloud?'ai-chat-entry':'ai-device-entry'} href={cloud?'/assistant':'/assistant?mode=device'}>
  <span class="ai-chat-mark" aria-hidden="true">✦</span>
  <span><strong>Манго · ИИ-ассистент</strong><small>{cloud?'Вопросы, идеи и тексты':'Команды и работа с текстом на устройстве'}</small></span><span aria-hidden="true">→</span>
 </a>;
}

type Mode='commands'|'browser'|'cloud';
type Dialog={draft:string;messages:Message[]};
const empty=():Dialog=>({draft:'',messages:[]});

export function AIChatPage({offlineOnly=false}:{offlineOnly?:boolean}={}){
 const [network,setNetwork]=useState(navigator.onLine);
 const [cloud,setCloud]=useState<'checking'|'ready'|'disabled'|'error'|'idle'>('idle');
 const [mode,setMode]=useState<Mode>(()=>offlineOnly||!navigator.onLine||new URLSearchParams(location.search).get('mode')==='device'?'commands':'cloud');
 const [device,setDevice]=useState<Capability>('unavailable'),[vision,setVision]=useState<Capability>('unavailable');
 // Keep all three contexts and drafts distinct, in memory, for this screen only.
 const [dialogs,setDialogs]=useState<Record<Mode,Dialog>>(()=>({cloud:empty(),browser:empty(),commands:empty()}));
 const {draft,messages}=dialogs[mode];
 const [busy,setBusy]=useState(false),[listening,setListening]=useState(false);
 const [photoVersion,setPhotoVersion]=useState(0);
 const [error,setError]=useState<unknown>(null),[clear,setClear]=useState(false);
 const request=useRef<AbortController>(),probe=useRef<AbortController>();
 const end=useRef<HTMLDivElement>(null),input=useRef<HTMLTextAreaElement>(null);
 const local=mode!=='cloud',locked=busy||listening||clear;
 const enabled=local||(!offlineOnly&&cloud==='ready'&&network);
 function update(next:Partial<Dialog>){
  setDialogs(prev=>({...prev,[mode]:{...prev[mode],...next}}));
 }
 async function check(){
  if (offlineOnly||!navigator.onLine) return;
  probe.current?.abort();
  const controller=new AbortController();probe.current=controller;
  setCloud('checking');
  try {
   const status=await get<{text:boolean}>('/ai/status',controller.signal);
   if (controller.signal.aborted) return;
   setCloud(status.text?'ready':'disabled');
   if (!status.text) setMode(current=>current==='cloud'?'commands':current);
  } catch {
   if (!controller.signal.aborted) {
    setCloud('error');setMode(current=>current==='cloud'?'commands':current);
   }
  }
 }
 useEffect(()=>{
  let alive=true;
  const networkChanged=()=>setNetwork(navigator.onLine);
  window.addEventListener('online',networkChanged);window.addEventListener('offline',networkChanged);
  if (mode==='cloud') void check();
  void deviceCapability(false).then(value=>{if(alive)setDevice(value)});
  void deviceCapability(true).then(value=>{if(alive)setVision(value)});
  return ()=>{
   alive=false;request.current?.abort();probe.current?.abort();
   window.removeEventListener('online',networkChanged);window.removeEventListener('offline',networkChanged);
  };
 },[]);
 useEffect(()=>{if(messages.length||busy)end.current?.scrollIntoView({block:'nearest'})},[mode,messages.length,busy]);
 function select(next:Mode) {
  if (locked||next===mode) return;
  if (next==='cloud'&&cloud!=='ready') void check();
  setMode(next);setError(null);
 }
 function choose(prompt:string){
  if(draft.trim()&&draft!==prompt&&!confirm('Заменить ваш черновик выбранным примером запроса?'))return;
  update({draft:prompt});input.current?.focus();
 }
 function dictate(text:string){
  const next=draft.trim()?draft+' '+text:text;
  if (next.length>4000){setError(new ApiError(400,'ai_length','Слишком длинная диктовка. В сообщении может быть до 4000 знаков.'));return}
  setError(null);update({draft:next});input.current?.focus();
 }
 async function send(){
  const prompt=draft.trim();
  if(!enabled||locked||request.current||!prompt||prompt.length>4000||(!local&&!navigator.onLine))return;
  const task=new AbortController();request.current=task;
  setBusy(true);setError(null);
  try{
   let text:string;
   if (mode==='commands') text=offlineReply(prompt);
   else if (mode==='browser') {
    if (!installed(device)) throw new Error('Unavailable');
    text=await deviceReply(device,task.signal,contextFor(messages),prompt);
   } else {
    const reply=await post<{text:string}>('/ai/generate',{kind:'chat',prompt,history:contextFor(messages)});
    if(!reply.text?.trim())throw new ApiError(502,'ai_empty','ИИ вернул пустой ответ. Попробуйте ещё раз.');
    text=reply.text;
   }
   if(!task.signal.aborted) update({messages:[...messages,{role:'user',content:prompt},{role:'assistant',content:text}],draft:''});
  }catch(e){
   if(task.signal.aborted)return;
   const labels:Record<string,string>={quota:'Дневной лимит ИИ исчерпан. Попробуйте завтра.',disabled:'ИИ пока не подключён или доступ отключён администратором.',provider_error:'Провайдер ИИ не ответил. Ваш текст сохранён — попробуйте отправить его позже.'};
   if(local) setError(new ApiError(400,'ai_local','Не удалось обработать запрос на устройстве. Попробуйте более короткий текст или новый диалог. В облако ничего не отправлено.'));
   else setError(e instanceof ApiError&&labels[e.code]?new ApiError(e.status,'ai_chat_'+e.code,labels[e.code]):e);
  }finally{if(request.current===task){request.current=undefined;if(!task.signal.aborted)setBusy(false)}}
 }
 const tasks=mode==='commands'?offlineTasks:mode==='browser'&&device==='en'?[
  {title:'Публикация',prompt:'Draft a short social post using only these facts: '},
  {title:'Краткое содержание',prompt:'Summarize the following text in three sentences: '}
 ]:suggestions;
 const english=mode==='browser'&&device==='en';
 return <section class="ai-chat" aria-label="Чат с ИИ">
  <header class="ai-chat-header">
   <div><span class="ai-chat-mark" aria-hidden="true">✦</span><div><h1>ИИ-ассистент</h1><p class="muted">Манго · SocialNet</p></div></div>
   {(!!messages.length)&&<button type="button" class="ghost" disabled={locked} onClick={()=>setClear(true)}>Новый диалог</button>}
  </header>
  <div class="ai-device-modes" role="group" aria-label="Модель Манго">
   <button type="button" disabled={locked} aria-pressed={mode==='commands'} onClick={()=>select('commands')}>На устройстве</button>
   {installed(device)&&<button type="button" disabled={locked} aria-pressed={mode==='browser'} onClick={()=>select('browser')}>Модель браузера</button>}
   {!offlineOnly&&<button type="button" disabled={locked||!network||cloud==='checking'} aria-pressed={!local} onClick={()=>select('cloud')}>Облако</button>}
  </div>
  {(offlineOnly||!network||cloud==='disabled'||cloud==='error'||cloud==='checking')&&<div class="ai-chat-status" role="status">
   {offlineOnly||!network?'Автономный режим. Облако недоступно.':cloud==='checking'?'Проверяем подключение к облаку…':cloud==='disabled'?'Облачный ИИ не подключён или доступ ограничен.':'Не удалось проверить доступ к облаку.'}
  </div>}
  {enabled&&<>
   <p class="ai-chat-notice">{!local?'После отправки провайдер ИИ получит ваш вопрос и до 10 последних пар сообщений облачного диалога.':
     mode==='browser'?'Текст остаётся на устройстве. Установленная языковая модель браузера отвечает '+(english?'на английском.':'на русском.'):
     'Компактная модель Манго распознаёт команды без сети. Тексты составляются по шаблонам. '+(!installed(device)?(device==='missing'?'Языковая модель браузера не установлена.':'Браузер не предоставляет локальную языковую модель.'):'')}
     {' '}У каждой модели свой диалог до закрытия экрана. Проверяйте ответы.</p>
   {local&&<PhotoPanel key={mode+photoVersion} vision={vision}/>}
   {!messages.length&&<div class="ai-chat-empty"><h2>С чего начнём?</h2>
    <p>{mode==='commands'?'Выберите команду и добавьте текст после двоеточия.':'Выберите задачу, уточните запрос и отправьте его. Манго ничего не публикует.'}</p>
    <div class={tasks===suggestions?'ai-chat-suggestions':'ai-chat-suggestions ai-device-tasks'}>{tasks.map(item=><button key={item.title} type="button" disabled={locked} onClick={()=>choose(item.prompt)}>{item.title}</button>)}</div>
   </div>}
  </>}
  <div class="ai-chat-messages" role="log" aria-label="Диалог с ИИ" aria-live="polite">
   {messages.map((m,i)=><article key={i} class={`ai-chat-message ai-chat-${m.role}`}><strong>{m.role==='user'?'Вы':'Манго'}</strong><p dir="auto">{m.content}</p></article>)}
   {busy&&<div class="ai-chat-message" role="status">Готовлю ответ…{local&&<button type="button" onClick={()=>{request.current?.abort();request.current=undefined;setBusy(false)}}>Отменить</button>}</div>}<div ref={end}/>
  </div>
  <ErrorLine error={error}/>
  {clear&&<div class="ai-chat-confirm" role="alert"><p>Удалить сообщения и черновик выбранной модели?</p>
   <button type="button" onClick={()=>{update(empty());setClear(false);setError(null);setPhotoVersion(v=>v+1)}}>Начать новый диалог</button><button type="button" onClick={()=>setClear(false)}>Отмена</button>
  </div>}
  {enabled&&<MangoVoice key={mode} busy={busy||clear} locked={listening} lock={setListening} append={dictate} answer={messages.at(-1)?.content} language={english?'en-US':'ru-RU'}/>}
  {(enabled||messages.length>0||draft)&&<form class="ai-chat-compose" onSubmit={e=>{e.preventDefault();void send()}}>
   <label class="sr-only" for="ai-prompt">Сообщение ИИ</label>
   <textarea id="ai-prompt" ref={input} rows={3} autoComplete="off" spellcheck={false} maxLength={4000} value={draft} disabled={!enabled||locked}
    placeholder={mode==='commands'?'Например, «Хештеги: утро в горах»':english?'Ask Mango in English…':'Напишите Манго…'}
    onInput={e=>update({draft:e.currentTarget.value})} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/>
   <div><small class="muted">{draft.length}/4000 · {local?'На устройстве':'Провайдер ИИ'} · Shift+Enter — новая строка</small>
    <button class="primary" disabled={!enabled||locked||!draft.trim()}>{busy?'Ожидаем ответ…':local?'Выполнить':'Отправить'}</button></div>
  </form>}
  {offlineOnly&&<a href="/offline">К сохранённым материалам</a>}
 </section>;
}
