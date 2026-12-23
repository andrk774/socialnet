import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {post,Post} from "./api.js";
import {PostList} from "./posts.js";
import {ErrorLine} from "./ui.js";

const topics = [
  ["mangohelp", "Нужна помощь"],
  ["mangooffer", "Могу помочь"],
  ["mangoswap", "Обменяю"],
  ["mangogive", "Отдам даром"]
] as const;

// Use the regular post audience, moderation, comments and remove actions.
// Exchanges never create a market order or reserve coins.
export function Exchange(){
 const [kind,select]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [notice,setNotice]=useState("");
 const [tag,label]=topics[kind];
 const [title,setTitle]=useState(""),[city,setCity]=useState(""),[description,setDescription]=useState("");
 const [audience,setAudience]=useState("friends");
 async function publish(add:(p:Post)=>void){
  if(busy||!title.trim()||!description.trim())return;
  setBusy(true);setError(null);setNotice("");
  try{
   const text=[label+" · "+title.trim(),city.trim(),description.trim(),"#"+tag].filter(Boolean).join("\n");
   const record=await post<Post>("/posts",{text,audience});
   add(record);setTitle("");setCity("");setDescription("");
   setNotice("Объявление опубликовано. Ответы появятся в комментариях.");
  }catch(e){setError(e);}finally{setBusy(false);}
 }
 return <section aria-label="Обмен и взаимопомощь">
  <div class="discover-notice">Здесь можно предложить помощь и обменяться вещами без оплаты. Объявление появится в профиле и в ленте по метке. Для отклика оставьте комментарий. Адрес и телефон в объявлении не указывайте.</div>
  <div class="discover-tabs">{topics.map(([key,name],i)=><button key={key} disabled={busy} aria-pressed={i===kind} onClick={()=>{select(i);setNotice("");setError(null);}}>{name}</button>)}</div>
  <PostList key={tag} path={"/hashtags/"+tag+"/posts"} empty="В этой категории пока нет доступных записей."
    header={add=><div>
     <details class="discover-editor">
      <summary>Разместить объявление · {label}</summary>
      <form class="stack" onSubmit={e=>{e.preventDefault();void publish(add);}}>
       <label>Заголовок<input required maxLength={100} value={title} disabled={busy} onInput={e=>setTitle(e.currentTarget.value)}/></label>
       <label>Город или район<input maxLength={70} value={city} disabled={busy} onInput={e=>setCity(e.currentTarget.value)}/></label>
       <label>Описание<textarea rows={4} required maxLength={1200} value={description} disabled={busy} onInput={e=>setDescription(e.currentTarget.value)}/></label>
       <label>Кто увидит объявление<select value={audience} disabled={busy} onChange={e=>setAudience(e.currentTarget.value)}>
        <option value="friends">Друзья</option><option value="everyone">Все</option>
       </select></label>
       <button class="primary" disabled={busy||!description.trim()||!title.trim()}>{busy?"Публикация…":audience==="friends"?"Опубликовать для друзей":"Опубликовать для всех"}</button>
       <ErrorLine error={error}/>
      </form>
     </details>
     {notice&&<p role="status">{notice}</p>}
    </div>}
   />
 </section>;
}
