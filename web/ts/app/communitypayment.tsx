import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, Page, post, UserCard } from "./api.js";
import { coins } from "./coins.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

type Payment = { to_user_id:number; amount:number; idempotency_key:string };
type Receipt = { balance:number; amount:number; transaction_id:number; replayed:boolean };

function Members({id, after, move, choose}:{
  id:number; after:number; move:(cursor:number)=>void; choose:(person:UserCard)=>void
}) {
  const members=useLoad(()=>get<Page<UserCard>>(`/communities/${id}/members?limit=50&after=${after}`),[id,after]);
  const me=useMe();
  if(members.error)return <div><ErrorLine error={members.error}/><button class="link" onClick={members.reload}>Повторить</button></div>;
  if(!members.data)return <Loading/>;
  const {items,next_cursor}=members.data;
  const people=items.filter(u=>u.id!==me?.id);
  return <div>
    {people.length ? <label>Получатель
      <select style={{maxWidth:"100%"}} value="" onChange={e=>{
        const user=people.find(u=>String(u.id)===e.currentTarget.value);
        if(user)choose(user);
      }}>
        <option value="">Выберите участника</option>
        {people.map(u=><option key={u.id} value={u.id}>{u.first_name} {u.last_name} · @{u.username}</option>)}
      </select>
    </label> : <p>На этой странице нет других участников.</p>}
    <div class="row">
      {!!after && <button class="link" onClick={()=>move(0)}>В начало списка</button>}
      {!!next_cursor && <button class="link" onClick={()=>move(next_cursor)}>Следующие участники</button>}
    </div>
  </div>;
}

export function CommunityPayment({id,balance,update}:{id:number;balance:number;update:(remaining:number)=>void}) {
  const me=useMe();
  const [after,move]=useState(0);
  const [open,setOpen]=useState(false);
  const [person,choose]=useState<UserCard|null>(null);
  const [error,setError]=useState<unknown>(null);
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [retry,setRetry]=useState<Payment|null>(null);
  const [busy,setBusy]=useState(false);
  const pending=useRef(false);
  if(!me?.email_verified)return <p>Для выплат участникам <a href="/settings">подтвердите почту</a>.</p>;
  async function submit(form:HTMLFormElement) {
    if(pending.current || !person || !me || person.id===me.id)return;
    const amount=retry?.amount ?? Number(new FormData(form).get("amount"));
    if(!Number.isSafeInteger(amount) || amount<1 || amount>1000000 || (!retry && amount>balance))return;
    const prompt=retry ? "Повторно проверить тот же перевод" : "Перевести из кошелька сообщества";
    if(!confirm(prompt+" · "+coins(amount)+" для @"+person.username+"?"))return;
    const request=retry ?? {amount,to_user_id:person.id,idempotency_key:crypto.randomUUID()};
    pending.current=true;
    setError(null);setBusy(true);
    try {
      const result=await post<Receipt>(`/communities/${id}/wallet/payout`,request);
      if(!result || result.amount!==amount || !Number.isSafeInteger(result.balance) || !result.transaction_id)throw new Error("Нет квитанции");
      setReceipt(result);
      setRetry(null);
      update(result.balance);
    }catch(e){
      // A dropped response can follow a committed transfer. Retry the same operation.
      if(!(e instanceof ApiError && [400,401,402,403,404,422].includes(e.status)))setRetry(request);
      setError(e);
    }finally{pending.current=false;setBusy(false)}
  }
  return <div>
    <button type="button" class="ghost" aria-expanded={open} onClick={()=>setOpen(!open)}>Выплата участнику</button>
    {open && <section>
      <p>Внутренние монеты SocialNet. Вывод денег на карту недоступен.</p>
      {receipt ? <div>
        <p role="status">{receipt.replayed?"Перевод уже учтён":"Перевод выполнен"} · @{person?.username} · {coins(receipt.amount)} · № {receipt.transaction_id}</p>
        <button class="link" onClick={()=>{setReceipt(null);choose(null)}}>Новый перевод</button>
      </div> : !person ? <Members key={after} id={id} after={after} move={move} choose={choose}/> :
      <form onSubmit={e=>{e.preventDefault();void submit(e.currentTarget)}}>
        <p>Получатель · <strong>@{person.username}</strong></p>
        {!retry && <button type="button" disabled={busy} class="link" onClick={()=>{choose(null);setError(null)}}>Сменить участника</button>}
        <label>Количество монет <input name="amount" type="number" inputMode="numeric" required min={1} step={1}
          max={retry?.amount ?? Math.min(balance,1000000)} disabled={busy || !!retry}/></label>
        <ErrorLine error={error}/>
        {retry && <p role="alert">Результат не подтверждён. Повторите этот запрос с тем же номером операции.</p>}
        <button class="primary" disabled={busy || (!retry && balance<1)}>{busy?"Проверяем…":retry?"Повторить запрос":"Выплатить монеты"}</button>
      </form>}
    </section>}
  </div>;
}
