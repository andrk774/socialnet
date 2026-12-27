import { SupportContext, contextFor } from "./supportcontext.js";
import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post, put } from './api.js';
import { ErrorLine, useLoad } from './ui.js';

type Submission = {id:string;title:string;status:'queued'|'retry'|'blocked'|'done';last_error:string;created_at:string;answered_at?:string;result?:{task_id:string;messenger_url:string;folder_url:string}};
type Inbox = {enabled:boolean;operator:boolean;items:Submission[]};
const labels = {queued:'Ожидает передачи',retry:'Повторим передачу',blocked:'Нужно повторить вручную',done:'Задача и файлы созданы'};
const encode = (file:File) => new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Не удалось прочитать файл'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});

export function FormsPage() {
 const params=new URLSearchParams(location.search);
 const id=params.get('submission');
 if(id)return <Question key={id} id={id}/>;
 const article=params.get('article')||'';
 const community=params.get('community')||'';
 const ad=params.get('ad')||'';
 const subject=/^[A-Z]{2}-[0-9]{1,5}$/.test(article)?'Вопрос по статье '+article:
   /^[1-9][0-9]{0,15}$/.test(community)?'Вопрос в поддержку · сообщество №'+community:
   /^[1-9][0-9]{0,15}$/.test(ad)?'Заявка по тестовой кампании №'+ad:'';
 return <NewForm key={subject} subject={subject} article={article}/>;
}

function Question({id}:{id:string}){
 const url='/forms/submissions/'+encodeURIComponent(id);
 const data=useLoad(()=>get<Submission & {text:string;operator:boolean;from_vk?:boolean;answer?:string;context?:{article:string;build:string;link:string}}>(url),[id]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<unknown>(null);
 const item=data.data;
 async function answer(e:Event){
   e.preventDefault();if(busy)return;
   const value=String(new FormData(e.currentTarget as HTMLFormElement).get("answer")||"").trim();
   if(!value||!confirm("Передать ответ автору обращения?"))return;
   setBusy(true);setError(null);
   try{await put(url+"/answer",{answer:value});data.reload()}catch(e){setError(e)}finally{setBusy(false)}
 }
 return <section class="library-panel"><a href="/forms">← Мои заявки</a><ErrorLine error={data.error??error}/>
 {item&&<div class="stack"><h1>{item.title}</h1><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.text}</p>
  {item.context&&<div style={{overflowWrap:"anywhere"}}>
    <p>{item.context.build}</p>
    {item.context.article&&<p><a href={"/help?article="+encodeURIComponent(item.context.article)}>Статья {item.context.article}</a></p>}
    {item.context.link&&<p>Адрес от пользователя · {item.context.link}</p>}
  </div>}
 <small>{labels[item.status]}</small>
 {item.result&&<a href={item.result.folder_url} target="_blank" rel="noopener noreferrer">Проверить материалы в CloudBox ↗</a>}
 {item.from_vk?<p>Заявка из VK. Ответ из SocialNet во ВКонтакте не отправляется.</p>:item.answer?<div><strong>Ответ сотрудника</strong><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.answer}</p></div>:
 item.operator?<form onSubmit={answer}><label>Ответ автору<textarea name="answer" rows={5} maxLength={4000} required/></label>
 <button class="primary" disabled={busy}>Ответить</button></form>:<p>Ответ появится здесь.</p>}
 <button class="ghost" onClick={data.reload}>Обновить</button></div>}</section>
}

function NewForm({subject,article}:{subject:string;article:string}) {
 const [data,setData]=useState<Inbox|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const id=useRef(crypto.randomUUID()),live=useRef(true);
 const load=async()=>{try{const next=await get<Inbox>('/forms');if(live.current)setData(next);}catch(e){if(live.current)setError(e);}};
 useEffect(()=>{live.current=true;void load();const timer=setInterval(()=>void load(),10000);return()=>{live.current=false;clearInterval(timer);};},[]);
 const send=async(e:Event)=>{
  e.preventDefault();if(busy)return;const form=e.currentTarget as HTMLFormElement;const f=new FormData(form);setBusy(true);setError(null);setNotice('');
  try {
   const files=f.getAll('files').filter((x):x is File=>x instanceof File&&x.name!=='');
   if(files.length>5||files.reduce((n,x)=>n+x.size,0)>4*1024*1024||files.some(x=>x.size===0)||new Set(files.map(x=>x.name)).size!==files.length)throw new Error('Выберите до 5 непустых файлов с разными именами, суммарно до 4 МиБ.');
   const request={id:id.current,context:contextFor(form),title:String(f.get('title')||''),text:String(f.get('text')||''),consent:f.has('consent'),files:await Promise.all(files.map(async x=>({name:x.name,data:await encode(x)})))};
   await post('/forms/submissions',request);
   if(!live.current)return;id.current=crypto.randomUUID();form.reset();setNotice('Заявка сохранена. Статус передачи появится ниже.');await load();
  }catch(e){if(live.current)setError(e);}finally{if(live.current)setBusy(false);}
 };
 return <section class="discover forms-page"><header class="discover-hero"><div><span class="discover-eyebrow">SOCIALNET · ЗАЯВКИ</span><h1>От идеи к делу</h1><p>Отправьте запрос и материалы. Получатель увидит задачу в Messenger, а файлы — в CloudBox.</p></div></header>
  <ErrorLine error={error}/><p role="status">{notice}</p>
  {data&&!data.enabled?<p class="discover-note">Приём заявок пока недоступен. Сохранённые заявки остаются в списке.</p>:null}
  <form class="discover-editor" onSubmit={send}><fieldset disabled={busy||!data?.enabled}>
   <label>Тема заявки<input name="title" defaultValue={subject} required maxLength={160} placeholder="Например, подготовить афишу мероприятия"/></label>
   <label>Что нужно сделать<textarea name="text" required maxLength={4000} rows={5} placeholder="Опишите результат, сроки и важные детали"/></label>
   <SupportContext article={article}/>
   <label>Материалы<input name="files" type="file" multiple/><small>До 5 файлов, суммарно до 4 МиБ.</small></label>
   <label class="discover-check"><input name="consent" type="checkbox" required/>Передать текст сотруднику поддержки в Messenger и отдельные копии файлов в CloudBox. Копии сохранятся у получателя.</label>
   <button class="primary" type="submit">{busy?'Сохраняем…':'Отправить заявку'}</button>
  </fieldset></form>
  <h2>{data?.operator?'Входящие и мои заявки':'Мои заявки'}</h2>
  {!data?<p>Загружаем заявки…</p>:data.items.length===0?<p>Здесь появятся отправленные заявки и результат их передачи.</p>:<div class="discover-grid">{data.items.map(item=><article class="discover-card" key={item.id}><div class="discover-card-body"><h3><a href={`/forms?submission=${item.id}`}>{item.title}</a></h3>{item.answered_at&&<strong>Есть ответ</strong>}<p><strong>{labels[item.status]}</strong></p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru')}</time>
   {item.last_error&&<p>{item.last_error}</p>}
   {item.result&&<p><a href={item.result.messenger_url} target="_blank" rel="noopener">Открыть Messenger</a> · <a href={item.result.folder_url} target="_blank" rel="noopener">Файлы в CloudBox</a></p>}
   {(item.status==='retry'||item.status==='blocked')&&<button disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{await post('/forms/submissions/'+item.id+'/retry');await load();}catch(e){setError(e);}finally{setBusy(false);}}}>Повторить передачу</button>}
  </div></article>)}</div>}
 </section>;
}
