import {FamilyControls} from "./family.js";
import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get, Page, patch, Self} from "./api.js";
import type {SecurityMethods} from "./securityfactor.js";
import {useMe,loadMe} from "./session.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";

interface SecurityEntry {id:number;type:string;user_agent:string;ip?:string;created_at:string}
interface Privacy {profile_visibility:string;online_visibility:string;friends_visibility:string;message_privacy:string;searchable:boolean}
const events:Record<string,string>={
 family_invite:"Приглашение в семью", family_accept:"Подключена семейная защита", family_mode:"Изменён режим защиты семьи", family_leave:"Завершена семейная связь",
 login_oidc:"Вход через Mango ID",login_mobile:"Вход через Mango ID с телефона",
 register:"Регистрация",login:"Вход",login_failed:"Неудачная попытка входа",login_new_device:"Вход с нового устройства",
 email_verified:"Почта подтверждена",password_reset:"Сброс пароля",password_changed:"Изменение пароля",
 qr_login_approved:"Подтверждён вход по QR-коду",identity_linked:"Связан сервис входа",backup_code_used:"Использован резервный код",
 "2fa_enabled":"Включена двухфакторная защита","2fa_disabled":"Отключена двухфакторная защита","2fa_failed":"Ошибка второго фактора",
 session_revoked:"Сеанс завершён",sessions_revoked:"Сеансы завершены",backup_codes_regenerated:"Обновлены резервные коды",
 refresh_token_reuse:"Обнаружено повторное использование токена"
};
function device(agent:string){
 const os=/iPhone|iPad/.test(agent)?"iOS":/Android|Windows|Linux|Mac OS/.exec(agent)?.[0]??"";
 const browser=agent.includes("Edg/")?"Edge":/Firefox|Chrome|Safari/.exec(agent)?.[0];
 return [browser,os].filter(Boolean).join(" · ")||"Устройство не определено";
}
function History(){
 const [stack,change]=useState<number[]>([]);
 const before=stack.at(-1);
 const page=useLoad(()=>get<Page<SecurityEntry>>("/users/me/login-history?limit=10"+(before?"&before="+before:"")),[before]);
 const next=page.data?.next_cursor;
 return <div><ErrorLine error={page.error}/>
 {!page.data&&!page.error&&<Loading/>}
 {page.data?.items.length===0&&<p>Событий пока нет</p>}
 {page.data?.items.map(e=><article key={e.id}><strong>{events[e.type]??"Событие безопасности"}</strong>
 <time>{new Date(e.created_at).toLocaleString("ru")}</time><small>{device(e.user_agent)} {e.ip}</small></article>)}
 <div class="row">{!!before&&<button onClick={()=>change(stack.slice(0,-1))}>Новее</button>}{next&&<button onClick={()=>change([...stack,next])}>Старше</button>}</div></div>
}
async function downloadData(id:number){
 const [account,sections,apps,stories]=await Promise.all([
  get<Self>("/users/me"),get("/users/me/profile-sections"),get("/users/me/authorized-apps"),get("/stories/preferences")
 ]);
 if(account.id!==id)throw new Error("Аккаунт изменился. Обновите страницу.");
 const snapshot={saved_at:new Date().toISOString(),account,sections,apps,stories};
 const url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:"application/json"}));
 const link=document.createElement("a");
 link.download="socialnet-"+account.username+".json";link.href=url;
 document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function AccountCheck(){
 const me=useMe()!;
 const [familyOpen,showFamily]=useState(false);
 const [show,expand]=useState(false),[busy,wait]=useState(false),[error,fail]=useState<unknown>(null),[note,say]=useState("");
 const status=useLoad(()=>Promise.all([
  get<Self&{privacy:Privacy}>("/users/me"),get<SecurityMethods>("/users/me/security-methods"),
  get<{items:{current:boolean}[]}>("/sessions"),get<{items:unknown[]}>("/users/me/authorized-apps")
 ]),[me.id,me.two_factor_enabled]);
 const [account,methods,sessions,apps]=status.data??[];
 const other=sessions?.items.filter(s=>!s.current).length;
 async function apply(family:boolean){
  if(busy)return;wait(true);say("");fail(null);
  try{
   if(family){
    const current=await get<Self&{privacy:Privacy}>("/users/me");
    if(current.id!==me.id)throw new Error("Аккаунт изменился. Обновите страницу.");
    const changes:Record<string,string|boolean>={searchable:false};
    for(const k of ["profile_visibility","online_visibility","friends_visibility","message_privacy"] as const){
     if(current.privacy[k]==="everyone")changes[k]="friends";
    }
    await patch("/users/me/privacy",changes);await loadMe();status.reload();say("Ограничения сохранены");
   }else await downloadData(me.id)
  }catch(e){fail(e)}finally{wait(false)}
 }
 return <section class="account-check"><h2>Проверка безопасности</h2>
 <ErrorLine error={status.error||error}/>
 {account&&methods&&<ul>
 <li>{account.email_verified?"Почта подтверждена":"Подтвердите почту для восстановления доступа."}</li>
 {methods.local_password&&<li>{account.two_factor_enabled?"Двухфакторная защита включена":"Включите двухфакторную защиту ниже."}</li>}
 {methods.mango_security_url&&<li><a target="_blank" rel="noopener noreferrer" href={methods.mango_security_url}>Проверить ключи доступа в Mango ID</a></li>}
 {!!other&&<li>Других сеансов · {other}. Завершите незнакомые сеансы ниже.</li>}
 {!!apps?.items.length&&<li>Доступ приложений · {apps.items.length}. Отзовите ненужные разрешения ниже.</li>}
 {account.privacy.message_privacy==="everyone"&&<li><a href="/settings?tab=privacy">Ограничить сообщения от незнакомых людей</a></li>}
 </ul>}
 <details onToggle={e=>expand(e.currentTarget.open)}><summary>История входов и изменений</summary>{show&&<History/>}</details>
 <details onToggle={e=>showFamily(e.currentTarget.open)}><summary>Семейные аккаунты и родительский контроль</summary>
 {familyOpen&&<FamilyControls key={me.id}/>}</details>
 <details><summary>Семейный режим приватности</summary>
 <p>Скрыть аккаунт из поиска. Ограничить открытые профиль, список друзей, статус в сети и сообщения кругом друзей. Более строгие ограничения сохранятся. Владелец может изменить настройки в любое время.</p>
 <button class="ghost" disabled={busy} onClick={()=>void apply(true)}>Применить ограничения</button> <a href="/settings?tab=privacy">Настроить вручную</a></details>
 <details><summary>Скачать данные аккаунта</summary><p>JSON содержит личные сведения, все разделы профиля, настройки приватности и список подключённых приложений. Публикации и переписка в файл не входят. Храните его в безопасном месте.</p>
 <button class="ghost" disabled={busy} onClick={()=>void apply(false)}>Скачать JSON</button></details>
 <p role="status">{note}</p></section>
}
