import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useRef,useState} from '../vendor/preact/hooks.js';
import {ApiError,get,post} from './api.js';
import {ErrorLine} from './ui.js';
type Message={role:'user'|'assistant';content:string};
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
 const [visible,setVisible]=useState(false);
 useEffect(()=>{let active=true;void get<{text:boolean}>('/ai/status').then(x=>{if(active)setVisible(x.text)},()=>{});return()=>{active=false}},[]);
 return visible?<a class="ai-chat-entry" href="/assistant"><span class="ai-chat-mark" aria-hidden="true">✦</span><span><strong>ИИ-ассистент</strong><small>Отдельный чат для вопросов, идей и текстов</small></span><span aria-hidden="true">→</span></a>:null;
}
export function AIChatPage(){
 const [ready,setReady]=useState<boolean|null>(null),[messages,setMessages]=useState<Message[]>([]),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[clear,setClear]=useState(false);
 const active=useRef(true),sending=useRef(false),end=useRef<HTMLDivElement>(null);
 async function check(){setError(null);setReady(null);try{const status=await get<{text:boolean}>('/ai/status');if(active.current)setReady(status.text)}catch(e){if(active.current){setReady(false);setError(e)}}}
 useEffect(()=>{active.current=true;void check();return()=>{active.current=false}},[]);
 useEffect(()=>{if(messages.length||busy)end.current?.scrollIntoView({block:'nearest'})},[messages.length,busy]);
 function choose(prompt:string){if(draft.trim()&&draft!==prompt&&!confirm('Заменить ваш черновик выбранным примером запроса?'))return;setDraft(prompt)}
 async function send(){
  const prompt=draft.trim();if(!ready||sending.current||!prompt)return;
  sending.current=true;setBusy(true);setError(null);
  try{
   const reply=await post<{text:string}>('/ai/generate',{kind:'chat',prompt,history:contextFor(messages)});
   if(!reply.text?.trim())throw new ApiError(502,'ai_empty','ИИ вернул пустой ответ. Попробуйте ещё раз.');
   if(active.current){setMessages([...messages,{role:'user',content:prompt},{role:'assistant',content:reply.text}]);setDraft('')}
  }catch(e){if(active.current){
   const labels:Record<string,string>={quota:'Дневной лимит ИИ исчерпан. Попробуйте завтра.',disabled:'ИИ пока не подключён или доступ отключён администратором.',provider_error:'Провайдер ИИ не ответил. Ваш текст сохранён — попробуйте отправить его позже.'};
   setError(e instanceof ApiError&&labels[e.code]?new ApiError(e.status,'ai_chat_'+e.code,labels[e.code]):e);
  }}finally{sending.current=false;if(active.current)setBusy(false)}
 }
 if(ready!==true)return <section class="ai-chat ai-chat-status" aria-label="ИИ-ассистент"><h1>ИИ-ассистент</h1>{ready===null?<p role="status">Проверяем подключение…</p>:<><ErrorLine error={error}/>{!error&&<p>ИИ-ассистент пока недоступен. Администратор должен подключить провайдера и разрешить доступ.</p>}<button type="button" class="primary" onClick={()=>void check()}>Проверить снова</button></>}<a href="/im">К сообщениям</a></section>;
 return <section class="ai-chat" aria-label="Чат с ИИ"><header class="ai-chat-header"><div><span class="ai-chat-mark" aria-hidden="true">✦</span><div><h1>ИИ-ассистент</h1><p class="muted">Идеи, ответы и помощь с текстами</p></div></div><button type="button" class="ghost" disabled={busy||!messages.length} onClick={()=>setClear(true)}>Новый диалог</button></header>
 <p class="ai-chat-notice">Провайдеру ИИ передаются ваш вопрос и последние сообщения этого диалога. История хранится только пока открыт этот экран. Ответы могут содержать ошибки.</p>
 <ErrorLine error={error}/>

 {ready&&messages.length===0&&<div class="ai-chat-empty"><h2>С чего начнём?</h2><p>Выберите задачу, уточните запрос и отправьте его. Ассистент подготовит текст; создание формы или публикация выполняются отдельно.</p><div class="ai-chat-suggestions">{suggestions.map(item=><button key={item.title} type="button" disabled={busy} onClick={()=>choose(item.prompt)}>{item.title}</button>)}</div></div>}
 <div class="ai-chat-messages" role="log" aria-label="Диалог с ИИ" aria-live="polite">{messages.map((m,i)=><article key={i} class={`ai-chat-message ai-chat-${m.role}`}><strong>{m.role==='user'?'Вы':'ИИ-ассистент'}</strong><p>{m.content}</p></article>)}{busy&&<div class="ai-chat-message" role="status">Готовлю ответ…</div>}<div ref={end}/></div>
 {clear&&<div class="ai-chat-confirm" role="alert"><p>Начать новый диалог? Сообщения на этом экране будут удалены.</p><button type="button" onClick={()=>{setMessages([]);setDraft('');setClear(false);setError(null)}}>Начать новый диалог</button><button type="button" onClick={()=>setClear(false)}>Отмена</button></div>}
 <form class="ai-chat-compose" onSubmit={e=>{e.preventDefault();void send()}}><label class="sr-only" for="ai-prompt">Сообщение ИИ</label><textarea id="ai-prompt" rows={3} maxLength={4000} value={draft} disabled={!ready||busy} placeholder="Напишите ИИ-ассистенту…" onInput={e=>setDraft(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/><div><small class="muted">{draft.length}/4000 · Shift+Enter — новая строка</small><button class="primary" disabled={!ready||busy||!draft.trim()}>{busy?'Ожидаем ответ…':'Отправить'}</button></div></form>
 </section>;
}
