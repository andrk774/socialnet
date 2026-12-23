import {can} from "./session.js";
import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,put} from "./api.js";
import {useLoad,Loading,ErrorLine} from "./ui.js";

type Item={title:string;quarter:string;segment:string;status:string;hypothesis:string;metric:string;guardrail:string;owner:string;result:string};
function saveRevenue(days:Metrics["daily"]){
 // Only UTC dates and integral counters. Never export buyer identifiers.
 const content=["Дата UTC;Сумма после возвратов (коп.);Покупки"];
 for(const row of days){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(row.day)||!Number.isSafeInteger(row.net)||!Number.isSafeInteger(row.orders)){
    alert("Сводка содержит неполные данные. Обновите страницу.");return;
  }
  content.push([row.day,row.net,row.orders].join(";"));
 }
 const link=document.createElement("a");
 link.href=URL.createObjectURL(new Blob(["\uFEFF",content.join("\r\n")],{type:"text/csv;charset=utf-8"}));
 link.download="mango-revenue-"+new Date().toISOString().slice(0,10)+".csv";
 link.click();window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
type Plan={version:number;targets:Record<string,number>;costs:number;cost_days:number;whale_rub:number;items:Item[]};
type Metrics={days:number;generated_at:string;users:number;active:number;payers:number;orders:number;gross:number;refunds:number;net:number;lifetime_net:number;repeat_payers:number;attempts:number;errors:number;canceled:number;registered:number;first_paid:number;repeat_paid:number;segments:Record<string,number>;events:Record<string,number>;tracking_since:string|null;daily:{day:string;orders:number;net:number}[];cohorts:{month:string;users:number;mature:number;payers30:number;net30:number}[]};
const segments:Record<string,string>={new:"Новички",returning:"Вернувшиеся",paying:"Платящие",whales:"Крупные плательщики",all:"Все"};
const statuses:Record<string,string>={backlog:"Бэклог",planned:"Запланировано",running:"В работе",review:"Разбор результатов",done:"Завершено",stopped:"Остановлено"};
const ratio=(a:number,b:number)=>b?a/b:null;
const rub=(n:number|null)=>n===null?"—":n.toLocaleString("ru-RU",{style:"currency",currency:"RUB",maximumFractionDigits:2});
const pct=(n:number|null)=>n===null?"—":`${n.toLocaleString("ru-RU",{maximumFractionDigits:2})}%`;
const blank=():Item=>({title:"",quarter:"",segment:"all",status:"backlog",hypothesis:"",metric:"",guardrail:"Удержание, жалобы, возвраты",owner:"",result:""});
function starter():Item[]{
 const names=["Подписка «Плюс»: объяснение ценности","Подарки и наборы стикеров","Поддержка авторов и сезонные предложения","Игровой ивент-пасс: проектирование экономики"];
 const now=new Date();const q=Math.floor(now.getMonth()/3);
 return names.map((title,i)=>({...blank(),title,quarter:`${now.getFullYear()+Math.floor((q+i)/4)} Q${(q+i)%4+1}`,segment:["new","returning","paying","all"][i],
 hypothesis:["A/B: обычная витрина против витрины с описанием преимуществ. Цена одинакова.","A/B: отдельные стикеры против тематических наборов без искусственного дефицита.","Проверить добровольную поддержку авторов и понятные сезонные предложения.","Для отдельной игры описать бесплатную и платную лестницы наград, лимиты бустеров и баланс ресурсов. Сначала прототип."][i],
 metric:"До старта задать основную метрику, минимальный эффект, размер выборки и длительность.",guardrail:"Не ухудшать D7/D30, долю возвратов и жалоб. Не ограничивать базовое общение."}));
}
export function MonetizationTab(){
 const [days,setDays]=useState(30);
 const data=useLoad(()=>get<{metrics:Metrics;plan:Plan}>(`/admin/monetization?days=${days}`),[days]);
 const [draft,setDraft]=useState<Plan|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState<unknown>(null);const [note,setNote]=useState("");
 if(!data.data)return data.error?<ErrorLine error={data.error}/>:<Loading/>;
 const {metrics:m,plan:saved}=data.data;const p=draft??saved;
 const change=(v:Partial<Plan>)=>{setDraft({...p,...v});setNote("");};
 const item=(idx:number,v:Partial<Item>)=>change({items:p.items.map((x,i)=>i===idx?{...x,...v}:x)});
 const save=async()=>{setBusy(true);setError(null);try{const r=await put<{version:number}>("/admin/monetization/plan",p);setDraft({...p,version:r.version});setNote("План и цели сохранены.");data.reload();}catch(e){setError(e);}finally{setBusy(false);}};
 const arpu=ratio(m.net/100,m.active),arppu=ratio(m.net/100,m.payers),conversion=ratio(m.first_paid*100,m.registered),paying=ratio(m.payers*100,m.active),ltv=ratio(m.lifetime_net/100,m.users);
 const roi=p.cost_days===days&&p.costs>0?(m.net/100-p.costs)/p.costs*100:null;
 const kpis:[string,string,number|null,string][]=[["arpu","ARPU",arpu,rub(arpu)],["arppu","ARPPU",arppu,rub(arppu)],["conversion","Первый платёж",conversion,pct(conversion)],["paying","Доля платящих",paying,pct(paying)],["ltv","Накопленный доход / пользователь",ltv,rub(ltv)],["roi","ROI по указанным расходам",roi,pct(roi)]];
 const download=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({metrics:m,plan:p},null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="socialnet-monetization.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div class="monetization">
  <section><div class="row"><h2>Монетизация</h2>{can("system.manage")&&<a href="/admin?tab=yookassa">Настройки ЮKassa</a>}<label>Период <select value={days} onChange={e=>setDays(+e.currentTarget.value)}>{[7,30,90].map(d=><option value={d}>{d} дней</option>)}</select></label><button class="ghost" onClick={()=>data.reload()}>Обновить</button><button class="ghost" onClick={download}>Экспорт JSON</button></div><ErrorLine error={data.error}/>
  <p class="muted">Заказы за выбранный период по дате создания, RUB. Возвраты учтены на текущий момент. Начисления администратора и переводы монет не являются выручкой.</p>
  <ul class="tiles">{kpis.map(([key,label,value,text])=><li class="tile" key={key}><span>{label}</span><strong class="tile-value">{text}</strong><small>Цель: {p.targets[key]??"не задана"}{p.targets[key]!==undefined&&value!==null?value>=p.targets[key]?" · достигнута":" · ниже цели":""}</small></li>)}</ul>
  <p>Оплачено: {rub(m.gross/100)} · Возвраты: {rub(m.refunds/100)} · После возвратов: {rub(m.net/100)}</p>
  <p>Активных: {m.active} · Плательщиков: {m.payers} · Покупок: {m.orders} · Средний чек после возвратов: {rub(ratio(m.net/100,m.orders))} · Покупок на плательщика: {ratio(m.orders,m.payers)?.toFixed(2)??"—"}</p>
  <details><summary>Как считаются показатели</summary><p>ARPU — доход после возвратов / активные пользователи. Активные — пользователи с продуктовыми событиями или оплатой за период. ARPPU — тот же доход / плательщики. Полностью возвращённые оплаты остаются в числе покупок и плательщиков.</p><p>Первый платёж — доля зарегистрированных за период, оплативших к текущему моменту. Накопленный доход — наблюдаемый доход за всю историю / все пользователи; это не прогноз LTV. ROI учитывает только вручную указанные расходы: включите комиссии, привлечение и обслуживание. Без расходов для выбранного периода ROI не рассчитывается.</p><p>Боты исключены. Дни графика — UTC. Отчёт по заказам не заменяет бухгалтерский отчёт о движении денег. Поздний возврат меняет исторические показатели.</p></details></section>
  <section><h2>Воронка новых пользователей</h2><div class="monetization-funnel">{[["Регистрация",m.registered],["Первый платёж",m.first_paid],["Повторная покупка",m.repeat_paid]].map(([label,n])=><article><strong>{n}</strong><span>{label}</span></article>)}</div><p class="muted">Одна когорта: регистрации за {days} дней, покупки до текущего момента. Исторического первого входа нет, поэтому начало воронки — регистрация.</p><h3>Витрина и платежи</h3><p>Уникальные посетители витрины: {m.events.store_view??0} · Нажали покупку: {m.events.buy_click??0} · Создано заказов: {m.attempts} · Ошибки создания: {m.errors} · Отменено: {m.canceled}</p><p class="muted">События витрины собираются с {m.tracking_since?new Date(m.tracking_since).toLocaleString("ru"):"первого посещения после обновления"}. Это независимые счётчики, а не строгая последовательная воронка. Незавершённый заказ не считается отказом.</p></section>
  <section><h2>Доход по дням</h2>{m.daily.length>0&&<button onClick={()=>saveRevenue(m.daily)}>Скачать сводку CSV</button>}{m.daily.length?<div class="monetization-table"><table><thead><tr><th>Дата UTC</th><th>После возвратов</th><th>Покупки</th><th>Динамика</th></tr></thead><tbody>{m.daily.map(d=><tr><td>{d.day}</td><td>{rub(d.net/100)}</td><td>{d.orders}</td><td><meter min={0} max={Math.max(1,...m.daily.map(x=>x.net))} value={d.net}/></td></tr>)}</tbody></table></div>:<p class="muted">За период нет оплаченных заказов.</p>}</section>
  <section><h2>Когорты регистрации · первые 30 дней</h2><div class="monetization-table"><table><thead><tr><th>Месяц</th><th>Регистрации</th><th>Достигли 30 дней</th><th>Платящие D30</th><th>Конверсия D30</th><th>Доход D30 / пользователь</th></tr></thead><tbody>{m.cohorts.map(c=><tr><td>{c.month}</td><td>{c.users}</td><td>{c.mature}</td><td>{c.payers30}</td><td>{pct(ratio(c.payers30*100,c.mature))}</td><td>{rub(ratio(c.net30/100,c.mature))}</td></tr>)}</tbody></table></div><p class="muted">Пользователи моложе 30 дней исключены из D30. После возвратов, без прогнозирования будущих покупок.</p></section>
  <section><h2>Сегменты</h2><ul class="tiles">{Object.entries({...segments,active_free:"Активные без оплаты за период",inactive:"Без активности за период"}).filter(([k])=>k!=="all").map(([k,v])=><li class="tile"><strong>{m.segments[k]??0}</strong><span>{v}</span></li>)}</ul><p class="muted">Сегменты не пересекаются: сначала крупные плательщики от {saved.whale_rub} ₽ за всю историю после возвратов, затем платящие за период, новички до 7 дней, вернувшиеся, остальные. Вернувшиеся — активны сейчас, пропустили предыдущий равный период, но имеют более ранние события. Недостаток истории не считается возвращением.</p></section>
  <fieldset disabled={busy}><legend>Цели и план команды</legend><div class="admin-edit-fields">{kpis.map(([key,label])=><label>{label} · цель<input type="number" min="0" step="0.01" value={p.targets[key]??""} onInput={e=>{const targets={...p.targets};if(e.currentTarget.value==="")delete targets[key];else targets[key]=+e.currentTarget.value;change({targets});}}/></label>)}<label>Расходы, ₽<input type="number" min="0" value={p.costs} onInput={e=>change({costs:+e.currentTarget.value})}/></label><label>Период расходов<select value={p.cost_days} onChange={e=>change({cost_days:+e.currentTarget.value})}>{[7,30,90].map(d=><option value={d}>{d} дней</option>)}</select></label><label>Крупный плательщик от, ₽<input type="number" min="1" value={p.whale_rub} onInput={e=>change({whale_rub:+e.currentTarget.value})}/></label></div>
  <h2>Дорожная карта и эксперименты</h2><p class="muted">Планирование гипотез, спринтов и ретроспектив. Статус «В работе» не включает платную механику и не распределяет пользователей в A/B-тест. Цели задайте после замера базовых показателей.</p>
  <div class="row"><button class="ghost" onClick={()=>change({items:[...p.items,blank()]})} disabled={p.items.length>=100}>Добавить гипотезу</button>{!p.items.length&&<button class="ghost" onClick={()=>change({items:starter()})}>Заполнить план на четыре квартала</button>}</div>
  {p.items.map((x,i)=><article class="monetization-experiment"><div class="admin-edit-fields"><label>Название<input maxLength={160} value={x.title} onInput={e=>item(i,{title:e.currentTarget.value})}/></label><label>Квартал / спринт<input maxLength={20} value={x.quarter} placeholder="2027 Q1 / S1" onInput={e=>item(i,{quarter:e.currentTarget.value})}/></label><label>Аудитория<select value={x.segment} onChange={e=>item(i,{segment:e.currentTarget.value})}>{Object.entries(segments).map(([k,v])=><option value={k}>{v}</option>)}</select></label><label>Статус<select value={x.status} onChange={e=>item(i,{status:e.currentTarget.value})}>{Object.entries(statuses).map(([k,v])=><option value={k}>{v}</option>)}</select></label><label>Ответственный<input maxLength={160} value={x.owner} onInput={e=>item(i,{owner:e.currentTarget.value})}/></label><label>Гипотеза, варианты A/B и выборка<textarea value={x.hypothesis} onInput={e=>item(i,{hypothesis:e.currentTarget.value})}/></label><label>Метрика успеха и срок<textarea value={x.metric} onInput={e=>item(i,{metric:e.currentTarget.value})}/></label><label>Условия остановки<textarea value={x.guardrail} onInput={e=>item(i,{guardrail:e.currentTarget.value})}/></label><label class="wide">Результат, демо, согласование и ретроспектива<textarea value={x.result} onInput={e=>item(i,{result:e.currentTarget.value})}/></label></div><button class="ghost danger" onClick={()=>change({items:p.items.filter((_,j)=>j!==i)})}>Убрать из плана</button></article>)}
  <ErrorLine error={error}/>{note&&<p role="status">{note}</p>}<button class="primary" onClick={save}>{busy?"Сохраняю…":"Сохранить цели и план"}</button><button class="ghost" onClick={()=>{setDraft(null);setError(null);data.reload();}}>Загрузить сохранённый план</button></fieldset>
 </div>;
}
