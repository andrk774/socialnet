import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {ApiError, get, post, put} from "./api.js";
import {Loading, ErrorLine, useLoad} from "./ui.js";
import {Icon} from "./shellparts.js";

type Operator = {name:string; inn:string; address:string; email:string; revision:number};
type Checkout = {
  version:number; shop_id:string; key_set:boolean; vat_code:number; tax_system_code:number;
  enabled:boolean; webhook_url:string; webhook_confirmed:boolean;
  shop_active:boolean; is_test:boolean; receipts_enabled:boolean; receipt_provider:string;
  verified_at:string|null; last_event:string; last_event_at:string|null;
  last_receipt:string; last_receipt_at:string|null; operator:Operator; operator_ready:boolean; inn_mismatch:boolean;
  source:"admin"|"environment"|"empty";
};
const endpoint = "/admin/yookassa";
const vat = ["Без НДС","0%","10%","20%","10/110","20/120","5%","7%","5/105","7/107","22%","22/122"];
const tax = ["Из настроек кассы","Общая","УСН «Доходы»","УСН «Доходы минус расходы»","ЕНВД","ЕСХН","Патент"];
const events = ["payment.succeeded","payment.canceled","refund.succeeded"];
const receiptText:Record<string,string> = {succeeded:"зарегистрирован",pending:"ожидает регистрации",canceled:"отклонён"};
const date = (v:string|null) => v ? new Date(v).toLocaleString("ru-RU",{dateStyle:"short",timeStyle:"short"}) : "";
const problem = (err:unknown) => err instanceof ApiError && /[а-яё]/i.test(err.message) ? err.message : "Не удалось выполнить запрос. Обновите страницу и проверьте состояние настроек.";

export function YooKassaTab(){
  const q=useLoad(()=>get<Checkout>(endpoint),[]);
  if(q.error) return <div><ErrorLine error={q.error}/><button class="ghost" onClick={q.reload}>Повторить</button></div>;
  if(!q.data) return <Loading/>;
  return <div class="yk-panel">
    <Merchant data={q.data} update={q.set}/>
    <OperatorForm data={q.data}/>
  </div>;
}

function Merchant({data:d,update}:{data:Checkout;update:(d:Checkout)=>void}){
  const [shop,setShop]=useState(d.shop_id);
  const [key,setKey]=useState("");
  const [rate,setRate]=useState(d.vat_code);
  const [system,setSystem]=useState(d.tax_system_code);
  const [confirmed,setConfirmed]=useState(d.webhook_confirmed);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [copy,setCopy]=useState("");
  const same=shop===d.shop_id;
  const changed=!same||!!key||rate!==d.vat_code||system!==d.tax_system_code||confirmed!==d.webhook_confirmed;
  const connected=same&&!!d.verified_at;
  const ready=connected&&d.shop_active&&!d.is_test&&d.receipts_enabled&&d.webhook_confirmed&&d.operator_ready&&!d.inn_mismatch&&d.webhook_url.startsWith("https://");
  const status=d.enabled?"Продажи включены":d.is_test?"Тестовый магазин":d.verified_at?"Продажи приостановлены":"Магазин не подключён";
  const items:[string,boolean][]=[
    ["Боевой магазин",connected&&d.shop_active&&!d.is_test],
    ["Чеки",connected&&d.receipts_enabled],
    ["Уведомления",connected&&d.webhook_confirmed],
    ["Реквизиты",d.operator_ready&&!d.inn_mismatch],
  ];
  async function save(action:"save"|"start"|"pause"){
    if(busy)return;
    if(action==="start"&&(!ready||changed||!confirm("Включить реальные платежи за монеты в магазине "+shop+"? Покупатели смогут оплачивать заказы в рублях.")))return;
    setBusy(true);setMessage("");setError("");
    try{
      const result=action==="pause"?await post<Checkout>(endpoint+"/pause"):await put<Checkout>(endpoint,{
        version:d.version,shop_id:shop,secret_key:key,vat_code:rate,tax_system_code:system,webhook_confirmed:confirmed,
        enabled:action==="start"||d.enabled&&d.source==="admin"
      });
      update(result);
      setShop(result.shop_id);setRate(result.vat_code);setSystem(result.tax_system_code);setConfirmed(result.webhook_confirmed);
      setMessage(action==="start"?"Приём платежей включён.":action==="pause"?"Новые покупки приостановлены. Обработка возвратов продолжается.":"Магазин проверен. Настройки сохранены.");
    }catch(err){setError(problem(err));}
    finally{setBusy(false);setKey("");}
  }
  async function copyURL(){
    try{await navigator.clipboard.writeText(d.webhook_url);setCopy("Адрес скопирован");}
    catch{setCopy("Выделите адрес и скопируйте его вручную.");}
  }
  return <form class="yk-form" autoComplete="off" onSubmit={e=>{e.preventDefault();void save("save");}} onInput={()=>{setMessage("");setError("");}}>
    <div class="yk-intro">
      <div class="yk-row"><div><h2>ЮKassa</h2><p>Оплата монет SocialNet в рублях</p></div><strong class={"yk-state"+(d.enabled?" active":"")}>{status}</strong></div>
      <ul class="yk-steps">{items.map(([title,ok])=><li key={title} class={ok?"done":""}><span aria-hidden="true">{ok?"✓":"○"}</span>{title}<span class="sr-only">{ok?" — готово":" — требуется настройка"}</span></li>)}</ul>
      {d.enabled&&d.source==="admin"&&<button type="button" class="ghost danger" disabled={busy} onClick={()=>void save("pause")}>Приостановить продажи</button>}
    </div>
    <div class="yk-grid">
      <section class="yk-card">
        <h3><Icon name="bag"/>Магазин</h3>
        <label>Shop ID<input required inputMode="numeric" pattern="[1-9][0-9]*" maxLength={32} placeholder="Номер магазина" value={shop} disabled={d.enabled} onInput={e=>{setShop(e.currentTarget.value.trim());setConfirmed(false);setKey("");}}/></label>
        <label>Секретный ключ<input required={!same||!d.key_set} type="password" maxLength={512} autoComplete="new-password" placeholder={same&&d.key_set?"Сохранён · введите для замены":"Ключ из кабинета ЮKassa"} value={key} onInput={e=>setKey(e.currentTarget.value)}/></label>
        <p>Ключ хранится в зашифрованном виде. Проверка магазина проходит без списания денег.</p>
        {connected?<p>Проверка {date(d.verified_at)} · {d.is_test?"тестовый режим":d.shop_active?"боевой магазин":"магазин отключён"}</p>:<a href="https://yookassa.ru/" target="_blank" rel="noopener noreferrer">Подключить магазин в ЮKassa</a>}
        {d.source==="environment"&&<p>Используется конфигурация сервера. Сохранение перенесёт управление в панель и приостановит продажи.</p>}
      </section>
      <section class="yk-card">
        <h3><Icon name="file"/>Электронные чеки</h3>
        <label>Ставка НДС<select value={rate} onChange={e=>setRate(+e.currentTarget.value)}>{vat.map((s,i)=><option key={i} value={i+1}>{s}</option>)}</select></label>
        <label>Система налогообложения<select value={system} onChange={e=>setSystem(+e.currentTarget.value)}>{tax.map((s,i)=><option key={i} value={i}>{s}</option>)}</select></label>
        <p>При оплате передаём в кассу подтверждённую почту покупателя и сумму заказа. Предмет расчёта — услуга, полный расчёт.</p>
        {connected?<p class={d.receipts_enabled?"":"error"}>{d.receipts_enabled?"Чеки включены в ЮKassa"+(d.receipt_provider?" · "+d.receipt_provider:""):"Включите отправку чеков в ЮKassa и повторите проверку."}</p>:<a href="https://yookassa.ru/developers/payment-acceptance/receipts/basics" target="_blank" rel="noopener noreferrer">Как подключить чеки</a>}
        {d.last_receipt&&<p>Последний статус чека · {receiptText[d.last_receipt]} · {date(d.last_receipt_at)}</p>}
      </section>
    </div>
    <section class="yk-card">
      <h3><Icon name="bell"/>Уведомления о платежах</h3>
      <p>В <a href="https://yookassa.ru/my/merchant/integration/http-notifications" target="_blank" rel="noopener noreferrer">кабинете ЮKassa</a> откройте «Интеграция» → «HTTP-уведомления». Добавьте этот адрес и выберите три события.</p>
      <div class="yk-copy"><code>{d.webhook_url}</code><button type="button" class="ghost" onClick={()=>void copyURL()}>Скопировать</button></div>
      {copy&&<p role="status">{copy}</p>}
      <div class="yk-events">{events.map(event=><code key={event}>{event}</code>)}</div>
      <label class="yk-check"><input type="checkbox" checked={confirmed} disabled={!shop||d.enabled&&d.source==="admin"} onChange={e=>setConfirmed(e.currentTarget.checked)}/><span>Я добавил адрес и включил все три события для этого магазина</span></label>
      <p>{d.last_event?"Последнее проверенное событие · "+d.last_event+" · "+date(d.last_event_at):"Проверенных уведомлений пока нет. Отметка выше подтверждает только вашу настройку."}</p>
    </section>
    <div class="yk-actions">
      {d.inn_mismatch&&<p class="error">ИНН оператора и магазина не совпадают.</p>}
      {!d.enabled&&!ready&&<p>Для запуска проверьте боевой магазин, чеки и уведомления. Опубликовать реквизиты можно отдельно ниже.</p>}
      {d.enabled&&changed&&<p>Изменения применятся к новым покупкам сразу после сохранения.</p>}
      {error&&<p class="error" role="alert">{error}</p>}
      {message&&<p role="status">{message}</p>}
      <div class="yk-buttons">
        <button class="primary" type="submit" disabled={busy}>{busy?"Подождите…":"Проверить и сохранить"}</button>
        {!d.enabled&&<button class="ghost" type="button" disabled={busy||!ready||changed} onClick={()=>void save("start")}>Включить продажи</button>}
      </div>
    </div>
  </form>;
}

function OperatorForm({data:d}:{data:Checkout}){
  const [op,setOp]=useState(d.operator);
  const [verified,setVerified]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  function field(k:"name"|"address"|"email"|"inn",label:string,n:number){
    return <label>{label}<input type={k==="email"?"email":"text"} inputMode={k==="inn"?"numeric":undefined}
      pattern={k==="inn"?"[0-9]{10}([0-9]{2})?":undefined} required maxLength={n} value={op[k]}
      onInput={e=>{setVerified(false);setError("");setOp({...op,[k]:e.currentTarget.value});}}/></label>;
  }
  async function publish(e:Event){
    e.preventDefault();
    if(!verified||busy||!confirm("Опубликовать реквизиты "+op.name+" (ИНН "+op.inn+")? Все пользователи, включая вас, должны будут заново принять документы."))return;
    setBusy(true);setError("");
    try{await put(endpoint+"/operator",{...op,publish:true});location.reload();}
    catch(err){setError(problem(err));setBusy(false);}
  }
  return <form class="yk-card" onSubmit={publish}>
    <div class="yk-row"><h3><Icon name="shield"/>Реквизиты оператора</h3><a href="/legal/privacy" target="_blank" rel="noopener">Редакция №{op.revision}</a></div>
    <p>{d.operator_ready?"Действующие реквизиты опубликованы.":"Укажите официальные данные оператора."} Они появятся в открытых документах SocialNet.</p>
    <div class="yk-grid">
      {field("name","Наименование организации или ФИО ИП",240)}
      {field("inn","ИНН",12)}
      {field("address","Адрес оператора",500)}
      {field("email","Почта для обращений",254)}
    </div>
    <label class="yk-check"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.currentTarget.checked)}/><span>Я проверил реквизиты и подтверждаю публикацию. Всем пользователям потребуется заново принять документы.</span></label>
    {d.enabled&&<p>Сначала приостановите продажи.</p>}
    {error&&<p class="error" role="alert">{error}</p>}
    <div><button class="primary" disabled={busy||!verified||d.enabled} type="submit">Опубликовать реквизиты</button></div>
  </form>;
}
