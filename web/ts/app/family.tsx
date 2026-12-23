import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,post} from "./api.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";

interface Link {
  id:number;
  username:string;
  role:"owner"|"guardian";
  active:boolean;
  mode:"friends"|"private";
}
const path="/users/me/family";

function FamilyForm({link,busy,submit}:{link:Link;busy:boolean;submit:(body:object,note:string)=>Promise<void>}){
  const guardian=link.role==="guardian";
  const [pin,setPIN]=useState("");
  const [consent,allow]=useState(false);
  const next=link.mode==="friends"?"private":"friends";
  async function update(e:Event){
    e.preventDefault();
    if(busy)return;
    setPIN("");
    await submit(link.active?{action:"mode",id:link.id,pin,mode:next}:{action:"accept",id:link.id,pin,consent},
      link.active?"Ограничения обновлены.":"Приглашение принято.");
  }
  function leave(){
    if(link.active&&!window.confirm("Завершить семейную защиту? Настройки приватности сохранятся, PIN будет удалён."))return;
    void submit({action:"leave",id:link.id},"Семейная связь удалена.");
  }
  return <article>
    <strong>{guardian?"Под вашей защитой":"Доверенный участник"} · @{link.username}</strong>
    <span>{link.active?(link.mode==="friends"?"Только друзья":"Закрытый режим"):guardian?"Приглашает вас настроить защиту":"Ожидается подтверждение"}</span>
    {guardian&&<form class="stack" onSubmit={update}>
      <label>{link.active?"Родительский PIN":"Придумайте родительский PIN из 6 цифр"}
        <input type="password" inputMode="numeric" autoComplete="off" required pattern="[0-9]{6}" maxLength={6}
          value={pin} onInput={e=>setPIN(e.currentTarget.value)}/></label>
      {!link.active&&<label><input type="checkbox" checked={consent} required onChange={e=>allow(e.currentTarget.checked)}/> Согласен управлять ограничениями этого аккаунта.</label>}
      <button type="submit" class="primary" disabled={busy}>{!link.active?"Принять приглашение":next==="private"?"Включить закрытый режим":"Разрешить режим «Только друзья»"}</button>
    </form>}
    <button class="ghost" disabled={busy} onClick={leave}>{link.active?"Завершить защиту":guardian?"Отклонить":"Отозвать приглашение"}</button>
  </article>;
}

export function FamilyControls(){
  const list=useLoad(()=>get<{items:Link[]}>(path),[]);
  const [name,setName]=useState("");
  const [consent,allow]=useState(false);
  const [busy,wait]=useState(false);
  const [error,fail]=useState<unknown>(null);
  const [note,say]=useState("");
  async function submit(body:object,note:string){
    if(busy)return;
    wait(true);fail(null);say("");
    try{
      await post(path,body);
      say(note);
      setName("");allow(false);
      list.reload();
    }catch(e){fail(e)}finally{wait(false)}
  }
  return <div class="family-controls">
    <p>Только для участников от 18 лет. Пригласите друга управлять ограничениями вашего аккаунта. Он получит приглашение в этом разделе и сможет выбрать режим по PIN. Переписка, пароли и доступ к аккаунту остаются у вас.</p>
    <ul>
      <li><b>Только друзья.</b> Аккаунт скрыт из поиска. Профиль, список друзей, статус в сети и новые личные обращения доступны максимум друзьям.</li>
      <li><b>Закрытый режим.</b> Эти сведения видны только владельцу, новые личные обращения закрыты. На ответы в уже начатых вами диалогах действуют обычные правила.</li>
    </ul>
    <p>Каждый может завершить защиту без PIN. При удалении из друзей связь прекращается. Более строгие настройки сохранятся, изменить их можно в разделе <a href="/settings?tab=privacy">«Приватность»</a>.</p>
    {!list.data&&!list.error&&<Loading/>}
    {list.data?.items.map(link=><FamilyForm key={link.id+"-"+link.active} link={link} busy={busy} submit={submit}/>)}
    {list.data&&!list.data.items.some(x=>x.role==="owner")&&<form class="stack" onSubmit={e=>{
      e.preventDefault();void submit({action:"invite",username:name.trim(),consent},"Приглашение отправлено. Оно действует 7 дней.");
    }}>
      <label>Имя друга<input required placeholder="@username" value={name} maxLength={33} onInput={e=>setName(e.currentTarget.value)}/></label>
      <label><input type="checkbox" required checked={consent} onChange={e=>allow(e.currentTarget.checked)}/> Разрешаю другу управлять обоими режимами. После принятия включится «Только друзья».</label>
      <button class="primary" disabled={busy||!consent}>Пригласить в семью</button>
    </form>}
    <button class="ghost" disabled={busy} onClick={list.reload}>Обновить список</button>
    <p role="status">{note}</p>
    <ErrorLine error={error||list.error}/>
  </div>;
}
