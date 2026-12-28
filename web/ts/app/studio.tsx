import { confirmTransfer } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useState,useRef} from "../vendor/preact/hooks.js";
import {get,post,Post} from "./api.js";
import { me as currentUser, useMe } from "./session.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";

type Video={title:string;plays:number;quarter:number;half:number;three:number;finish:number;converted:number;seconds:number[];measured:number};
type Entry={id:number;title:string;likes:number;comments:number;shares:number;reach:number;trial:boolean;clips?:Video[];product_id?:number;partners?:{name:string;accepted:boolean}[]};
type Group={id:number;name:string;slug:string};
type Data={posts:Entry[];invites?:{id:number;title:string;username:string}[];shops?:{id:number;title:string}[];groups?:Group[];nearby?:{id:number;title:string;place:string;starts_at:string}[];local_groups?:Group[]};
type Panel={manage:boolean;member:boolean;price:number;until?:string;rules?:{words:string;links:boolean;city:string;auto_days:number;blocked:number;approved:number;members:number;paid:number;pending:number};notes?:{id:number;body:string;created_at:string}[]};

function useAction(done:()=>void){
 const [busy,pending]=useState(false),[error,fail]=useState<unknown>(null),[note,say]=useState("");
 const lock=useRef(false);
 async function send(body:object,success="Готово",route="/studio",authorize?:()=>Promise<boolean>){
  if(lock.current)return;
  lock.current=true;pending(true);fail(null);say("");
  try{
   if(route==="/wallet/transfer" && (!authorize || !await authorize()))return;
   await post(route,body);
   if(route==="/wallet/transfer")celebrate("coins");
   done();say(success);
  }
  catch(e){fail(e);}
  finally{lock.current=false;pending(false);}
 }
 return {send,busy,result:<div role="status"><ErrorLine error={error}/>{note}</div>};
}
const pct=(n:number,total:number)=>total?Math.round(n*100/total):0;
export function retentionAdvice(v:Video){
 if(v.plays<10)return "Для подсказки нужно хотя бы 10 зрителей.";
 // Compare adjacent windows, to reduce noise from isolated skipped seconds.
 if(v.measured>=10&&v.seconds.length>=6){
  const width=Math.min(5,Math.floor(v.seconds.length/3));
  const mean=(at:number)=>v.seconds.slice(at,at+width).reduce((a,b)=>a+b,0)/width;
  let drop=0,at=0;
  for(let i=width;i<=v.seconds.length-width;i++){
   const change=mean(i-width)-mean(i);
   if(change>drop){drop=change;at=i}
  }
  if(drop/v.measured>=.15)return "На "+(at+1)+"-й секунде доля зрителей в среднем на "+pct(drop,v.measured)+" п. п. ниже, чем за предыдущие "+width+" с. Проверьте этот переход и попробуйте сократить паузу перед ним.";
 }
 if(v.quarter/v.plays<.6)return "Первую четверть посмотрели "+pct(v.quarter,v.plays)+"% зрителей. Попробуйте показать результат в начале и сократить вступление.";
 if(v.finish/v.plays<.4)return "До конца дошли "+pct(v.finish,v.plays)+"% зрителей. Попробуйте более короткий монтаж и сравните долю досмотров.";
 if(v.converted===0)return "После просмотра пока нет новых подписок. Расскажите в финале, когда выйдет продолжение.";
 return "Досмотрели "+pct(v.finish,v.plays)+"% зрителей. Сравните с другим клипом той же длины, меняя только первые кадры.";
}
function Retention({video:v}:{video:Video}){
 const [second,pick]=useState(1);
 const series:[string,number][]=[["Начали",v.plays],["25%",v.quarter],["50%",v.half],["75%",v.three],["Досмотрели",v.finish]];
 return <section class="sn-retention"><strong>{v.title}</strong>
 {series.map(([label,n])=><div><span>{label}</span><progress aria-label={label} value={n} max={v.plays||1}/><b>{n} · {pct(n,v.plays)}%</b></div>)}
 {!!v.measured&&!!v.seconds?.length&&<details class="second-retention">
 <summary>Удержание по секундам</summary>
 <p>Зрителей с посекундными данными · {v.measured}. Повторные просмотры за одну секунду учитываются один раз.</p>
 <div class="second-chart" aria-hidden="true">{v.seconds.map((n,i)=><span key={i} title={`${i+1} с · ${n}`} class={i===second-1?"picked":""} style={{height:`${Math.max(2,pct(n,v.measured))}%`}} onPointerMove={()=>pick(i+1)} onClick={()=>pick(i+1)}/>)}</div>
 <input aria-label="Секунда клипа" type="range" min="1" max={v.seconds.length} value={second} onInput={e=>pick(+e.currentTarget.value)}/>
 <output>{second} с · {v.seconds[second-1]} зр. · {pct(v.seconds[second-1],v.measured)}%</output>
 </details>}
 <p><strong>Подсказка автору</strong> · {retentionAdvice(v)}</p>
 <small>Подписались за сутки после просмотра · {v.converted}</small></section>;
}
function TrialComparison({rows}:{rows:Entry[]}){
 const trials=rows.filter(x=>x.trial),published=rows.filter(x=>!x.trial&&x.clips?.length);
 if(!trials.length)return null;
 const rate=(items:Entry[])=>{
  const views=items.reduce((s,r)=>s+r.reach,0);
  const events=items.reduce((s,r)=>s+r.likes+r.comments+r.shares,0);
  return views? (100*events/views).toLocaleString("ru",{maximumFractionDigits:1}):"—";
 };
 return <section class="sn-trial-comparison"><h2>Как идут пробные показы</h2>
  <p>Реакции, комментарии и пересылки на 100 просмотров. Сравнение по загруженным публикациям без поправки на возраст клипа.</p>
  <p>У опубликованных клипов · {rate(published)} (записей {published.length})</p>
  {trials.map(t=><article key={t.id}><a href={"/p/"+t.id}>{t.title||"Клип №"+t.id}</a>
   <strong>{rate([t])}</strong><span>{t.reach} просм.</span></article>)}
  <small>Проба длится до 24 часов. Затем клип появится в основной ленте. Открыть его раньше можно в карточке ниже.</small>
 </section>
}

export function Studio(){
 const creator=useMe();
 const [cid,group]=useState(0),[area,search]=useState("");
 const data=useLoad(()=>get<Data>("/studio?area="+encodeURIComponent(area)+(cid?"&community="+cid:"")),[cid,area]);
 const {busy,result,send}=useAction(data.reload);
 const d=data.data,rows=d?.posts??[];
 const sum=(field:"reach"|"likes"|"comments"|"shares")=>rows.reduce((total,row)=>total+row[field],0);
 return <div class="sn-studio">
 <section><header><h1>Аудитория и публикации</h1><a href="/studio">Кабинет автора</a><a href="/statistics">По датам</a>{creator&&<a href={"/digital?author="+creator.id}>Товары и платные подписки</a>}</header>
 <label>Публикации<select value={cid} onChange={e=>group(+e.currentTarget.value)}><option value="0">Личные записи</option>{d?.groups?.map(g=><option value={g.id}>{g.name}</option>)}</select></label>
 <div class="sn-summary">{(["reach","likes","comments","shares"] as const).map((k,i)=><div><b>{sum(k).toLocaleString("ru")}</b>{["Просмотры","Реакции","Комментарии","Пересылки"][i]}</div>)}</div>
 <small>Последние 100 записей. Просмотры считаются по уникальным зрителям каждой записи. Удержание клипов за 30 дней. Досмотром считается воспроизведение от 95% ролика.</small></section>
 <TrialComparison rows={rows}/>
 <ErrorLine error={data.error}/>{result}{!d&&!data.error&&<Loading/>}
 {!!d?.invites?.length&&<section><h2>Приглашения в соавторы</h2>{d.invites.map(x=><article>
 <a href={"/p/"+x.id}>@{x.username} · {x.title||"Публикация"}</a><p>После согласия запись появится в вашем профиле и ленте подписчиков.</p>
 <button disabled={busy} onClick={()=>send({action:"accept",post_id:x.id})}>Принять</button>
 <button disabled={busy} onClick={()=>send({action:"leave",post_id:x.id})}>Отклонить</button></article>)}</section>}
 <section><h2>Рядом с вами</h2><form onSubmit={e=>{e.preventDefault();search(String(new FormData(e.currentTarget).get("area")).trim());}}><input name="area" maxLength={80} placeholder="Город или место" aria-label="Город или место"/><button class="primary">Найти</button></form>
 {area&&d&&!d.nearby?.length&&!d.local_groups?.length&&<p>Пока нет подходящих событий и сообществ.</p>}
 {d?.local_groups?.map(g=><p><a href={"/c/"+g.slug}>{g.name}</a></p>)}
 {d?.nearby?.map(e=><p><a href={"/events/"+e.id}>{e.title}</a> · {new Date(e.starts_at).toLocaleDateString("ru")} · {e.place}</p>)}</section>
 {d&&!rows.length&&<section>Когда вы опубликуете первую запись, здесь появятся её показатели.</section>}
 {rows.map(x=><section key={x.id}>
 <header><a href={"/p/"+x.id}><strong>{x.title||"Запись №"+x.id}</strong></a>{x.trial&&<button disabled={busy} onClick={()=>send({action:"publish",post_id:x.id})}>Завершить пробный показ</button>}</header>
 <p>{x.reach} просм. · {x.likes} реакц. · {x.comments} коммент. · {x.shares} пересылок</p>
 {x.clips?.map(v=><Retention video={v}/>)}
 {!cid&&<details><summary>Соавторы и товар</summary>
 <p>До трёх друзей с открытым профилем. Правка текста или аудитории снимает соавторство.</p>
 {x.partners?.map(q=><p>@{q.name} · {q.accepted?"Соавтор":"Ожидает"} <button disabled={busy} onClick={()=>send({action:"remove",post_id:x.id,username:q.name})}>Убрать</button></p>)}
 <form onSubmit={e=>{e.preventDefault();const username=String(new FormData(e.currentTarget).get("user")).trim();void send({action:"invite",post_id:x.id,username},"Приглашение появится в кабинете друга");}}>
 <input required name="user" maxLength={35} placeholder="@имя друга" aria-label="Имя друга"/><button disabled={busy}>Пригласить</button></form>
 {(d?.shops?.length||x.product_id)?<form onSubmit={e=>{e.preventDefault();void send({action:"product",post_id:x.id,product_id:Number(new FormData(e.currentTarget).get("product"))});}}>
 <select aria-label="Товар" name="product" value={x.product_id||0}><option value="0">Без товара</option>{d?.shops?.map(i=><option value={i.id}>{i.title}</option>)}</select><button disabled={busy}>Сохранить</button></form>:<a href="/market">Добавить свой товар в Маркет</a>}</details>}
 </section>)}
 </div>;
}

export function StudioGroup({id}:{id:number}){
 const data=useLoad(()=>get<Panel>("/studio?panel=1&community="+id),[id]);
 const {busy,result,send}=useAction(data.reload);
 const [key]=useState(()=>crypto.randomUUID());
 const d=data.data,r=d?.rules;
 if(!d||(!d.manage&&!d.price&&!d.until))return null;
 return <details class="sn-studio sn-panel"><summary>{d.manage?"Правила, заявки и подписка":"Подписка на материалы"}</summary>
 {result}<ErrorLine error={data.error}/>
 {r&&<><p>Участники · {r.members}　Заявки · {r.pending}　Подписки · {r.paid}</p>
 <p>Принято автоматически · {r.approved||0}　Остановлено комментариев · {r.blocked||0}</p>
 <form class="sn-fields" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void send({action:"rules",community_id:id,words:f.get("words"),links:f.has("links"),auto_days:Number(f.get("days")),price:Number(f.get("price")),city:f.get("city")});}}>
 <label>Город сообщества<input name="city" maxLength={80} defaultValue={r.city||""}/></label>
 <label>Стоп-фразы для комментариев, по одной в строке<textarea name="words" rows={3} defaultValue={r.words||""}/></label>
 <small>При заданных фразах также блокируются одинаковые комментарии за минуту.</small>
 <label><input type="checkbox" name="links" checked={r.links||false}/> Блокировать ссылки в комментариях</label>
 <label>Автоприём в закрытую группу с подтверждённой почтой. Возраст аккаунта в днях, 0 отключает приём<input type="number" name="days" min="0" max="3650" defaultValue={r.auto_days||0}/></label>
 <label>Цена за 30 дней в монетах, 0 отключает продажи<input type="number" name="price" min="0" max="100000" defaultValue={d.price}/></label>
 <button class="primary" disabled={busy}>Сохранить правила</button></form>
 <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,body=String(new FormData(form).get("body"));if(confirm("Опубликовать материал для платных подписчиков?"))void send({action:"note",community_id:id,body});}}>
 <textarea required name="body" placeholder="Материал для подписчиков" maxLength={3000}/><button disabled={busy}>Опубликовать</button></form></>}
 {!d.manage&&(d.until?<p>Открыто до {new Date(d.until).toLocaleString("ru")}</p>:d.member?<button class="primary" disabled={busy} onClick={()=>{if(confirm("Списать "+d.price+" монет за 30 дней доступа без автопродления?"))void send({action:"pass",community_id:id,price:d.price,key});}}>Открыть на 30 дней · {d.price} монет</button>:<p>Для подписки вступите в сообщество.</p>)}
 {d.notes?.map(n=><article key={n.id}><small>{new Date(n.created_at).toLocaleDateString("ru")}</small><p>{n.body}</p></article>)}
 </details>;
}

export function Credit({item,compact=false}:{item:Post;compact?:boolean}){
 const me=useMe(),s=item.studio;
 const [key]=useState(()=>crypto.randomUUID());
 const [sent,set]=useState(false);
 const {busy,result,send}=useAction(()=>set(true));
 if(item.community)return null;
 return <div class="sn-credit">
 {s?.trial&&<a href="/studio/insights">Пробный показ</a>}
 {s?.partners?.map(name=><a href={"/u/"+name}>+ @{name}</a>)}
 {s?.product&&<a href={"/market?product="+s.product.id}>{s.product.title} · {s.product.price} {s.product.stock?"монет":"монет · нет в наличии"}</a>}
 {!compact&&me&&me.id!==item.author.id&&<details><summary>Поддержать автора</summary>
 <p class="muted">Под записью перевод не появится. Автор увидит ваше имя в кошельке и уведомлении.</p>
 <form onSubmit={e=>{
  e.preventDefault();
  if(sent||busy)return;
  const form=e.currentTarget,amount=Number(new FormData(form).get("sum"));
  void send({to_user_id:item.author.id,amount,memo:"Поддержка автора",idempotency_key:key},"Перевод выполнен","/wallet/transfer",async()=>{
   if(!await confirmTransfer({amount,recipient:"@"+item.author.username,kind:"person"}))return false;
   return form.isConnected&&currentUser()?.id===me.id;
  });
 }}>
 <input type="number" min="1" max="1000000" required disabled={sent||busy} name="sum" aria-label="Монеты" defaultValue={10}/><button disabled={sent||busy}>Перевести монеты</button></form>{result}</details>}
 {!compact&&me&&s?.partners?.includes(me.username)&&<button disabled={busy||sent} onClick={()=>send({action:"leave",post_id:item.id},"Соавторство снято")}>Выйти из соавторов</button>}
 </div>;
}
