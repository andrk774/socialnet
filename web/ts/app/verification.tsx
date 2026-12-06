import {guardedHref} from "./link-safety.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,put,Page} from "./api.js";
import {ErrorLine,Loading,Empty,useLoad,Time} from "./ui.js";
interface Request {user_id:number;username:string;name:string;status:string;category:string;evidence_url:string;statement:string;reason:string;submitted_at:string;reviewed_at:string|null}
const labels:Record<string,string>={none:"Заявка ещё не подана",pending:"На рассмотрении",approved:"Страница подтверждена",rejected:"Заявка отклонена",revoked:"Отметка снята"};

export function VerificationSettings(){
 const data=useLoad(()=>get<Request>("/users/me/verification"),[]);
 const [category,setCategory]=useState("person"),[url,setURL]=useState(""),[statement,setStatement]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const value=data.data;
 return <section class="verification-page"><h1>Верификация страницы</h1><p>Галочка означает, что администрация проверила принадлежность страницы человеку или организации. Она не даёт дополнительных прав и не является рекомендацией публикаций.</p><p>Укажите публичный сайт или профиль, где есть обратная ссылка на вашу страницу SocialNet. Не отправляйте паспорта, пароли и другие закрытые сведения.</p><ErrorLine error={error||data.error}/>{!value&&!data.error&&<Loading/>}{value&&<><p class="verification-status" role="status">{labels[value.status]??value.status}</p>{value.reason&&<p>Основание решения: {value.reason}</p>}{value.status!=="pending"&&value.status!=="approved"&&<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);try{await put("/users/me/verification",{category,evidence_url:url,statement});data.reload()}catch(e){setError(e)}finally{setBusy(false)}}}><label>Категория<select value={category} onChange={e=>setCategory(e.currentTarget.value)}><option value="person">Публичная личность</option><option value="creator">Автор или исполнитель</option><option value="organization">Организация</option></select></label><label>Ссылка, подтверждающая принадлежность страницы<input required type="url" placeholder="https://…" maxLength={2048} value={url} onInput={e=>setURL(e.currentTarget.value)}/></label><label>Как проверить, что страница принадлежит вам<textarea required minLength={20} maxLength={2000} rows={4} value={statement} onInput={e=>setStatement(e.currentTarget.value)}/></label><p class="muted">После отказа или снятия отметки повторная заявка доступна через 7 дней. Статус и решение появятся здесь.</p><button class="primary" disabled={busy}>{busy?"Отправка…":"Подать заявку"}</button></form>}</>}</section>;
}

export function VerificationAdmin(){
 const [status,setStatus]=useState("pending");
 return <section class="verification-page"><h2>Верификация</h2><p class="muted">Проверьте принадлежность страницы по независимому источнику и обратной ссылке. Отметки команды и сервиса управляются отдельно в карточке пользователя.</p><nav class="hub-tabs" aria-label="Статусы верификации">{["pending","approved","rejected","revoked"].map(s=><button aria-pressed={s===status} onClick={()=>setStatus(s)}>{labels[s]}</button>)}</nav><VerificationQueue key={status} status={status}/></section>;
}
function VerificationQueue({status}:{status:string}){
 const [before,setBefore]=useState<number|null>(null);const data=useLoad(()=>get<Page<Request>>(`/admin/verifications?status=${status}&limit=20${before?`&before=${before}`:""}`),[before]);
 return <><ErrorLine error={data.error}/>{!data.data&&!data.error&&<Loading/>}{data.data?.items.map(v=><VerificationReview key={`${v.user_id}:${v.status}`} value={v} refresh={data.reload}/>)}{data.data&&!data.data.items.length&&<Empty>В этом списке пока нет заявок.</Empty>}<div class="library-actions">{before&&<button class="ghost" onClick={()=>setBefore(null)}>В начало списка</button>}{data.data?.next_cursor&&<button class="ghost" onClick={()=>setBefore(data.data!.next_cursor)}>Следующая страница</button>}</div></>;
}
function VerificationReview({value:v,refresh}:{value:Request;refresh:()=>void}){
 const [reason,setReason]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 async function decide(status:string){if(busy)return;setBusy(true);setError(null);try{await put(`/admin/verifications/${v.user_id}`,{status,reason});window.dispatchEvent(new Event("socialnet-account-labels-changed"));refresh()}catch(e){setError(e)}finally{setBusy(false)}}
 return <article class="verification-review"><h3><a href={`/u/${v.username}`}>{v.name} · @{v.username}</a></h3><small><Time iso={v.submitted_at}/></small><p>{v.statement}</p><a href={guardedHref(v.evidence_url)} target="_blank" rel="noopener noreferrer">Открыть подтверждающую ссылку ↗</a>{v.reason&&<p>{v.reason}</p>}<ErrorLine error={error}/>{["pending","approved"].includes(v.status)&&<><label>Основание решения (видно заявителю)<textarea minLength={10} maxLength={1000} value={reason} onInput={e=>setReason(e.currentTarget.value)} rows={2}/></label><div class="library-actions">{v.status==="pending"?<><button class="primary" disabled={busy||reason.trim().length<10} onClick={()=>void decide("approved")}>Подтвердить</button><button class="ghost" disabled={busy||reason.trim().length<10} onClick={()=>void decide("rejected")}>Отклонить</button></>:<button class="ghost" disabled={busy||reason.trim().length<10} onClick={()=>void decide("revoked")}>Снять отметку</button>}</div></>}</article>;
}
