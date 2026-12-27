import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { Empty, ErrorLine, Loading, Time, useLoad } from "./ui.js";

type Receipt = {
 id:number; status:string; target_type:string; created_at:string; reason:string;
 explanation:string; appeal:string; appeal_state:string; appeal_reply:string;
};
const statuses:Record<string,string>={open:"На рассмотрении",resolved:"Приняты меры",dismissed:"Отклонена"};
const decisions:Record<string,string>={pending:"Обжалование отправлено",upheld:"Решение подтверждено",reopened:"Назначена повторная проверка"};
const types:Record<string,string>={post:"Публикация",message:"Сообщение",comment:"Комментарий",user:"Профиль",community:"Сообщество",track:"Трек",video:"Видео",document:"Документ",article:"Статья",review:"Отзыв",companion:"Объявление",route_point:"Точка маршрута",route:"Маршрут"};

export function ReportHistory(){
 return <section class="library-panel stack" style={{marginBottom:"7rem"}}><a href="/help">← Помощь</a><h1>Мои жалобы</h1>
 <p>Скрытие в ленте влияет только на то, что видите вы. Жалобу рассматривает модератор. Его решение можно обжаловать один раз.</p>
 <ReceiptList staff={false}/></section>
}
export function AppealQueue({reload}:{reload:()=>void}){
 return <details class="library-panel"><summary>Обжалования для независимой проверки</summary>
 <p>Здесь только обращения, по которым решение принимал другой модератор. Повторная проверка возвращает жалобу в очередь. Видимость материала остаётся прежней.</p>
 <ReceiptList staff reload={reload}/></details>
}
function ReceiptList({staff,reload}:{staff:boolean;reload?:()=>void}){
 const [before,page]=useState(0);
 const path=(staff?"/mod/appeals":"/reports/mine")+(before?"?before="+before:"");
 const list=useLoad(()=>get<{items:Receipt[];before?:number}>(path),[path]);
 return <div class="stack" style={{overflowWrap:"anywhere"}}>
   <div class="row"><button type="button" class="link" onClick={list.reload}>Обновить список</button>
   {before>0&&<button class="link" onClick={()=>page(0)}>К последним</button>}</div>
   {list.error?<ErrorLine error={list.error}/>:!list.data?<Loading/>:!list.data.items.length?<Empty>Список пуст.</Empty>:
   list.data.items.map(r=><ReceiptCard key={r.id} r={r} staff={staff} reload={()=>{list.reload();reload?.()}}/>)}
   {list.data?.before&&<button class="ghost" onClick={()=>page(list.data!.before!)}>Более ранние</button>}
 </div>
}
function ReceiptCard({r,staff,reload}:{r:Receipt;staff:boolean;reload:()=>void}){
 const [text,setText]=useState("");
 const [error,setError]=useState<unknown>(null);
 const [busy,setBusy]=useState(false);
 async function send(action?:string){
  if(!text.trim()||busy)return;
  setBusy(true);setError(null);
  try{
   if(staff)await post("/mod/reports/"+r.id+"/review-appeal",{action,reply:text.trim()});
   else await post("/reports/"+r.id+"/appeal",{text:text.trim()});
   setText("");reload();
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <article class="library-panel" aria-label={"Жалоба №"+r.id}>
   <h3>№{r.id} · {types[r.target_type]||"Материал"} · {statuses[r.status]}</h3>
   <Time iso={r.created_at}/><p>{r.reason}</p>
   {r.explanation&&<p><strong>{r.status==="open"?"Первое решение":"Решение"}</strong> · {r.explanation}</p>}
   {r.appeal_state&&<div role="status"><strong>{decisions[r.appeal_state]}</strong><p>{r.appeal}</p>{r.appeal_reply&&<p>Ответ · {r.appeal_reply}</p>}</div>}
   {(staff||(!r.appeal_state&&r.status!=="open"))&&<div class="stack">
    <label>{staff?"Ответ заявителю":"Почему вы не согласны с решением?"}
     <textarea rows={3} maxLength={1000} value={text} onInput={e=>setText(e.currentTarget.value)}/></label>
    <ErrorLine error={error}/>
    <div class="row"><button type="button" class="primary" disabled={busy||!text.trim()} onClick={()=>void send("reopened")}>{staff?"На повторную проверку":"Обжаловать решение"}</button>
     {staff&&<button type="button" class="ghost" disabled={busy||!text.trim()} onClick={()=>void send("upheld")}>Подтвердить решение</button>}</div>
   </div>}
 </article>
}
