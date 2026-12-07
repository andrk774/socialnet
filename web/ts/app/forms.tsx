import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { ErrorLine } from './ui.js';

type Submission = {id:string;title:string;status:'queued'|'retry'|'blocked'|'done';last_error:string;created_at:string;result?:{task_id:string;messenger_url:string;folder_url:string}};
type Inbox = {enabled:boolean;operator:boolean;items:Submission[]};
const labels = {queued:'Ожидает передачи',retry:'Повторим передачу',blocked:'Нужно повторить вручную',done:'Задача и файлы созданы'};
const encode = (file:File) => new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=()=>reject(new Error('Не удалось прочитать файл'));reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.readAsDataURL(file);});

export function FormsPage() {
 const [data,setData]=useState<Inbox|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const id=useRef(crypto.randomUUID()),live=useRef(true);
 const load=async()=>{try{const next=await get<Inbox>('/forms');if(live.current)setData(next);}catch(e){if(live.current)setError(e);}};
 useEffect(()=>{live.current=true;void load();const timer=setInterval(()=>void load(),10000);return()=>{live.current=false;clearInterval(timer);};},[]);
 const send=async(e:Event)=>{
  e.preventDefault();if(busy)return;const form=e.currentTarget as HTMLFormElement;const f=new FormData(form);setBusy(true);setError(null);setNotice('');
  try {
   const files=f.getAll('files').filter((x):x is File=>x instanceof File&&x.name!=='');
   if(files.length>5||files.reduce((n,x)=>n+x.size,0)>4*1024*1024||files.some(x=>x.size===0)||new Set(files.map(x=>x.name)).size!==files.length)throw new Error('Выберите до 5 непустых файлов с разными именами, суммарно до 4 МиБ.');
   const request={id:id.current,title:String(f.get('title')||''),text:String(f.get('text')||''),consent:f.has('consent'),files:await Promise.all(files.map(async x=>({name:x.name,data:await encode(x)})))};
   await post('/forms/submissions',request);
   if(!live.current)return;id.current=crypto.randomUUID();form.reset();setNotice('Заявка сохранена. Статус передачи появится ниже.');await load();
  }catch(e){if(live.current)setError(e);}finally{if(live.current)setBusy(false);}
 };
 return <section class="discover forms-page"><header class="discover-hero"><div><span class="discover-eyebrow">SOCIALNET · ЗАЯВКИ</span><h1>От идеи к делу</h1><p>Отправьте запрос и материалы. Получатель увидит задачу в Messenger, а файлы — в CloudBox.</p></div></header>
  <ErrorLine error={error}/><p role="status">{notice}</p>
  {data&&!data.enabled?<p class="discover-note">Приём заявок пока недоступен. Сохранённые заявки остаются в списке.</p>:null}
  <form class="discover-editor" onSubmit={send}><fieldset disabled={busy||!data?.enabled}>
   <label>Тема заявки<input name="title" required maxLength={160} placeholder="Например, подготовить афишу мероприятия"/></label>
   <label>Что нужно сделать<textarea name="text" required maxLength={4000} rows={5} placeholder="Опишите результат, сроки и важные детали"/></label>
   <label>Материалы<input name="files" type="file" multiple/><small>До 5 файлов, суммарно до 4 МиБ.</small></label>
   <label class="discover-check"><input name="consent" type="checkbox" required/>Передать текст и файлы получателю заявки в Messenger и CloudBox. Это заявка для обработки, а не зашифрованная переписка.</label>
   <button class="primary" type="submit">{busy?'Сохраняем…':'Отправить заявку'}</button>
  </fieldset></form>
  <h2>{data?.operator?'Входящие и мои заявки':'Мои заявки'}</h2>
  {!data?<p>Загружаем заявки…</p>:data.items.length===0?<p>Здесь появятся отправленные заявки и результат их передачи.</p>:<div class="discover-grid">{data.items.map(item=><article class="discover-card" key={item.id}><div class="discover-card-body"><h3>{item.title}</h3><p><strong>{labels[item.status]}</strong></p><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('ru')}</time>
   {item.last_error&&<p>{item.last_error}</p>}
   {item.result&&<p><a href={item.result.messenger_url} target="_blank" rel="noopener">Открыть Messenger</a> · <a href={item.result.folder_url} target="_blank" rel="noopener">Файлы в CloudBox</a></p>}
   {(item.status==='retry'||item.status==='blocked')&&<button disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{await post('/forms/submissions/'+item.id+'/retry');await load();}catch(e){setError(e);}finally{setBusy(false);}}}>Повторить передачу</button>}
  </div></article>)}</div>}
 </section>;
}
