import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useRef,useState} from '../vendor/preact/hooks.js';
import {get,post} from './api.js';
import {ErrorLine} from './ui.js';
type Step={label:string;approver_id:number};
type Trigger={kind:'manual'|'interval'|'webhook';minutes:number;title:string;description:string;rotate_token?:boolean;next_run_at?:string;last_error?:string};
type Flow={id:number;name:string;steps:Step[];enabled:boolean;trigger?:Trigger};
type Run={id:string;workflow_id:number;initiator_id:number;title:string;description:string;steps:Step[];current_step:number;status:string;decisions:{step:number;actor_id:number;decision:string;comment:string;at:string}[]};
type Data={can_edit:boolean;flows:Flow[];members:{id:number;username:string}[];runs:Run[]};
const labels:Record<string,string>={pending:'Ожидает решения',approved:'Согласовано',rejected:'Отклонено',cancelled:'Отменено',approve:'Согласовать',reject:'Отклонить',cancel:'Отменить'};
export function WorkflowsPage({myId}:{myId:number}){
 const [community,setCommunity]=useState(Number(new URLSearchParams(location.search).get('community'))||0),[communities,setCommunities]=useState<{id:number;name:string}[]>([]);
 const [data,setData]=useState<Data|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[edit,setEdit]=useState<Flow|null>(null),[notice,setNotice]=useState('');
 const [hook,setHook]=useState<{id:number;token:string}|null>(null);
 const base='/communities/'+community;const load=()=>get<Data>(base+'/workflows').then(setData);
 useEffect(()=>{let live=true;get<{items:{id:number;name:string}[]}>('/communities').then(x=>{if(live)setCommunities(x.items)},e=>{if(live)setError(e)});return()=>{live=false}},[]);
 useEffect(()=>{setData(null);setError(null);setEdit(null);if(!community)return;let live=true;const update=()=>get<Data>(base+'/workflows').then(x=>{if(live)setData(x)},e=>{if(live)setError(e)});void update();const timer=setInterval(update,15000);return()=>{live=false;clearInterval(timer)}},[community]);
 const act=async(path:string,body:unknown)=>{if(busy)return false;setBusy(true);setError(null);setNotice('');try{const result=await post<{id:number;trigger_token?:string}|undefined>(base+path,body);if(result?.trigger_token)setHook({id:result.id,token:result.trigger_token});await load();setNotice('Сохранено');return true}catch(e){setError(e);return false}finally{setBusy(false)}};
 const person=(id:number)=>data?.members.find(m=>m.id===id)?.username??'Участник №'+id;
 return <section class="discover"><header class="discover-hero"><div><span class="discover-eyebrow">MANGO BOT PLATFORM</span><h1>Сценарии и согласования</h1><p>Соберите последовательность решений. Новая заявка проходит этапы по порядку и сохраняет историю согласования.</p></div></header>
 <label>Сообщество<select disabled={busy} value={community} onChange={e=>{const id=Number(e.currentTarget.value);setCommunity(id);setHook(null);history.replaceState(null,'','?community='+id)}}><option value={0}>Выберите сообщество</option>{communities.map(c=><option value={c.id}>{c.name}</option>)}</select></label><ErrorLine error={error}/><p role="status">{notice}</p>
 {hook&&<aside class="workflow-secret" role="region" aria-label="Подключение события"><h2>Подключение события</h2><p>Скопируйте ключ сейчас: повторно он не показывается. Он позволяет запускать только этот сценарий.</p><label>Адрес для POST-запроса<input readOnly value={location.origin+'/api/v1/workflow-hooks/'+hook.id}/></label><label>Ключ запуска<input readOnly type="password" autoComplete="off" value={hook.token}/></label><button onClick={async()=>{try{await navigator.clipboard.writeText(hook.token);setNotice('Ключ скопирован')}catch(e){setError(e)}}}>Скопировать ключ</button><p>Передавайте ключ в Authorization: Bearer, а уникальный event_id — в JSON. Повтор того же события не создаёт новую заявку.</p><button onClick={()=>setHook(null)}>Закрыть</button></aside>}
 {community>0&&!data&&<p>Загрузка…</p>}{data&&<>
 {data.can_edit&&<><button onClick={()=>setEdit({id:0,name:'',enabled:true,steps:[{label:'Согласование',approver_id:myId}]})}>Создать сценарий</button>{edit&&<FlowEditor key={edit.id} flow={edit} members={data.members} busy={busy} save={async flow=>{if(await act('/workflows',flow))setEdit(null)}} cancel={()=>setEdit(null)}/>}</>}
 <h2>Сценарии</h2>{data.flows.length===0&&<p>Администратор может создать первый сценарий.</p>}<div class="discover-grid">{data.flows.map(f=><article class="discover-card" key={f.id}><div class="discover-card-body"><h3>{f.name}</h3><p class="workflow-trigger-badge">{f.trigger?.kind==='interval'?'Автоматически · каждые '+f.trigger.minutes+' мин':f.trigger?.kind==='webhook'?'Автоматически · входящее событие':'Ручной запуск'}</p>{f.enabled&&f.trigger?.next_run_at&&<p>Следующий запуск: {new Date(f.trigger.next_run_at).toLocaleString()}</p>}{f.trigger?.last_error&&<p role="status">{f.trigger.last_error}</p>}<ol>{f.steps.map(s=><li>{s.label} · {person(s.approver_id)}</li>)}</ol>{data.can_edit&&<button onClick={()=>setEdit(f)}>Изменить</button>}{f.enabled?<RunForm key={f.id} busy={busy} send={(v)=>act('/workflow-runs',{...v,workflow_id:f.id})}/>:<p>Сценарий выключен</p>}</div></article>)}</div>
 <h2>Заявки</h2>{data.runs.length===0&&<p>Здесь появятся ваши заявки и назначенные вам согласования.</p>}<div class="discover-grid">{data.runs.map(r=><article class="discover-card" key={r.id}><div class="discover-card-body"><h3>{r.title}</h3><p>{r.description}</p><strong>{labels[r.status]}</strong>{r.status==='pending'&&<p>Этап {r.current_step+1}: {r.steps[r.current_step].label} · {person(r.steps[r.current_step].approver_id)}</p>}<ol>{r.decisions.map(d=><li>{person(d.actor_id)} · {d.decision==='approve'?'Согласовано':d.decision==='reject'?'Отклонено':'Отменено'} · {new Date(d.at).toLocaleString()}{d.comment&&<p>{d.comment}</p>}</li>)}</ol>
 {r.status==='pending'&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const button=(e as SubmitEvent).submitter as HTMLButtonElement|null;if(button)void act('/workflow-runs/'+r.id+'/decision',{step:r.current_step,decision:button.value,comment:String(f.get('comment')||'')})}}><fieldset disabled={busy}><label>Комментарий<textarea name="comment" maxLength={1000}/></label>{r.steps[r.current_step].approver_id===myId&&<><button type="submit" class="primary" value="approve">Согласовать</button><button type="submit" value="reject">Отклонить</button></>}{(r.initiator_id===myId||data.can_edit)&&<button type="submit" value="cancel">Отменить заявку</button>}</fieldset></form>}
 </div></article>)}</div></>}
 </section>
}
function RunForm({busy,send}:{busy:boolean;send:(v:{id:string;title:string;description:string})=>Promise<boolean>}){
 const id=useRef(crypto.randomUUID());return <form onInput={()=>{id.current=crypto.randomUUID()}} onSubmit={async e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);if(await send({id:id.current,title:String(f.get('title')),description:String(f.get('description'))})){id.current=crypto.randomUUID();form.reset()}}}><fieldset disabled={busy}><label>Тема заявки<input name="title" maxLength={160} required/></label><label>Описание<textarea name="description" maxLength={4000}/></label><button class="primary">Запустить согласование</button></fieldset></form>
}
function FlowEditor({flow,members,busy,save,cancel}:{flow:Flow;members:Data['members'];busy:boolean;save:(f:Flow)=>Promise<void>;cancel:()=>void}){
 const [draft,setDraft]=useState<Flow>({...flow,steps:flow.steps.map(x=>({...x})),trigger:flow.trigger?{...flow.trigger,rotate_token:false}:{kind:'manual',minutes:60,title:'Новая заявка',description:''}});
 const dragging=useRef<number|null>(null);
 const trigger=draft.trigger!;
 const setTrigger=(value:Partial<Trigger>)=>setDraft({...draft,trigger:{...trigger,...value}});
 const change=(i:number,value:Partial<Step>)=>setDraft({...draft,steps:draft.steps.map((s,n)=>n===i?{...s,...value}:s)});
 const move=(i:number,direction:number)=>{const steps=[...draft.steps],j=i+direction;if(j<0||j>=steps.length)return;[steps[i],steps[j]]=[steps[j],steps[i]];setDraft({...draft,steps})};
 const drop=(at:number)=>{const from=dragging.current;dragging.current=null;if(from===null||from===at||busy)return;const steps=[...draft.steps];steps.splice(at,0,steps.splice(from,1)[0]);setDraft({...draft,steps})};
 return <form class="discover-editor workflow-editor" onSubmit={e=>{e.preventDefault();void save(draft)}}>
  <h2>{draft.id?'Редактирование':'Новый сценарий'}</h2><fieldset disabled={busy}>
  <label>Название<input value={draft.name} maxLength={160} required onInput={e=>setDraft({...draft,name:e.currentTarget.value})}/></label>
  <div class="workflow-canvas">
   <section class="workflow-node workflow-trigger"><strong>Начало</strong>
    <label>Запуск<select aria-label="Запуск" value={trigger.kind} onChange={e=>setTrigger({kind:e.currentTarget.value as Trigger['kind']})}><option value="manual">Вручную</option><option value="interval">По расписанию</option><option value="webhook">При входящем событии</option></select></label>
    {trigger.kind==='interval'&&<><label>Интервал, минуты<input type="number" min={5} max={10080} required value={trigger.minutes} onInput={e=>setTrigger({minutes:Number(e.currentTarget.value)})}/></label><p>Первый запуск — через указанный интервал после сохранения. Пропущенные интервалы объединяются в один запуск.</p></>}
    {trigger.kind!=='manual'&&<><label>Тема автоматической заявки<input required maxLength={160} value={trigger.title} onInput={e=>setTrigger({title:e.currentTarget.value})}/></label><label>Описание заявки<textarea maxLength={4000} value={trigger.description} onInput={e=>setTrigger({description:e.currentTarget.value})}/></label><p>Автозапуск выполняется от вашего имени и остановится при потере прав. Не больше 20 запусков в час на пользователя.</p></>}
    {trigger.kind==='webhook'&&<><p>После сохранения получите адрес события и ключ для подключения бота или сервиса.</p>{draft.id>0&&<label><input type="checkbox" checked={!!trigger.rotate_token} onChange={e=>setTrigger({rotate_token:e.currentTarget.checked})}/>Заменить ключ и отключить прежнее подключение</label>}</>}
   </section>
   {draft.steps.map((s,i)=><Fragment key={i}><div aria-hidden="true" class="workflow-arrow">↓</div>
    <section class="workflow-node workflow-approval" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();drop(i)}}>
     <header><strong>Этап {i+1} · согласование</strong><button type="button" class="workflow-drag" draggable={!busy} onDragStart={e=>{dragging.current=i;e.dataTransfer?.setData('text/plain',String(i))}} onDragEnd={()=>{dragging.current=null}} aria-label={'Перетащить этап '+(i+1)}>⠿</button></header>
     <label>Название этапа<input required maxLength={160} value={s.label} onInput={e=>change(i,{label:e.currentTarget.value})}/></label>
     <label>Согласующий<select aria-label="Согласующий" value={s.approver_id} onChange={e=>change(i,{approver_id:Number(e.currentTarget.value)})}>{members.map(m=><option value={m.id}>{m.username}</option>)}</select></label>
     <div class="workflow-node-actions"><button type="button" disabled={i===0} onClick={()=>move(i,-1)} aria-label={'Поднять этап '+(i+1)}>↑</button><button type="button" disabled={i===draft.steps.length-1} onClick={()=>move(i,1)} aria-label={'Опустить этап '+(i+1)}>↓</button><button type="button" disabled={draft.steps.length===1} onClick={()=>setDraft({...draft,steps:draft.steps.filter((_,n)=>n!==i)})}>Удалить этап</button></div>
    </section></Fragment>)}
   <div aria-hidden="true" class="workflow-arrow">↓</div><div class="workflow-node workflow-result">Результат · согласовано или отклонено</div>
  </div>
  <button type="button" disabled={draft.steps.length>=10} onClick={()=>setDraft({...draft,steps:[...draft.steps,{label:'Согласование',approver_id:members[0]?.id??0}]})}>Добавить этап</button>
  <label><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft({...draft,enabled:e.currentTarget.checked})}/>Сценарий включён</label>
  <p>Изменения применяются к новым заявкам. Уже запущенные сохраняют свои этапы.</p><button type="submit" class="primary">Сохранить</button><button type="button" onClick={cancel}>Закрыть</button>
 </fieldset></form>
}
