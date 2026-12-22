import { FamilyPlans, Plan } from "./plans.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, del, Photo } from "./api.js";
import { ErrorLine, Time, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
import { useMe } from "./session.js";

interface Album {id:number;title:string;owner_id:number}
interface Shared {plans?:Plan[];owner_id:number;members:number[];items:{media_id:string;url:string;caption:string;author_id:number;can_edit:boolean}[];
  history:{id:number;action:string;actor_id:number;created_at:string}[]}

export function SharedAlbums({photos}:{photos:Photo[]}) {
  useLocale();
  const albums=useLoad(()=>get<{items:Album[]}>("/shared-albums"),[]);
  const [id,setID]=useState(0);
  return <section class="library-panel">
    <h2>{t("album.shared")}</h2>
    <ErrorLine error={albums.error}/>
    <select aria-label={t("album.shared")} value={id} onChange={e=>setID(Number(e.currentTarget.value))}>
      <option value="0">{t("album.choose")}</option>
      {albums.data?.items.map(a=><option value={a.id}>{a.title} · #{a.owner_id}</option>)}
    </select>
    {id>0&&<Contributions key={id} id={id} photos={photos}/>}
  </section>;
}

function Contributions({id,photos}:{id:number;photos:Photo[]}) {
  const me=useMe();
  const path="/shared-albums/"+id;
  const album=useLoad(()=>get<Shared>(path),[path]);
  const [user,setUser]=useState(""),[photo,setPhoto]=useState(""),[caption,setCaption]=useState("");
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  async function change(part:string,remove=false){
    if(busy)return;
    setBusy(true);setError(null);
    try{
      if(remove)await del(path+part);
      else if(part.startsWith("/members/"))await put(path+part);
      else await put(path+part,{caption});
      setUser("");setPhoto("");setCaption("");album.reload();
    }catch(e){setError(e);}finally{setBusy(false);}
  }
  if(album.error)return <div><ErrorLine error={album.error}/><button type="button" onClick={album.reload}>Обновить альбом</button></div>;
  if(!album.data)return <ErrorLine error={album.error}/>;
  const owner=album.data.owner_id===me?.id;
  return <fieldset disabled={busy}>
    <ErrorLine error={error||album.error}/>
    <p>{t("album.notice")}</p>
    <FamilyPlans path={path} plans={album.data.plans||[]} reload={album.reload}/>
    {owner&&<small>Новые участники увидят семейный календарь и список покупок этого альбома.</small>}
    {owner&&<form onSubmit={e=>{e.preventDefault();void change("/members/"+user);}}>
      <input type="number" min="1" required placeholder={t("album.user")} value={user} onInput={e=>setUser(e.currentTarget.value)}/>
      <button>{t("album.invite")}</button>
    </form>}
    {album.data.members.map(uid=><span class="chip">#{uid} {owner&&<button onClick={()=>{if(confirm(t("album.confirm")))void change("/members/"+uid,true);}}>{t("album.revoke")}</button>}</span>)}
    <div class="row">{photos.map(p=><button key={p.id} aria-pressed={photo===p.id} onClick={()=>{setPhoto(p.id);setCaption(album.data?.items.find(x=>x.media_id===p.id)?.caption??"");}}>
      <img width="60" height="60" src={p.thumb_url} alt={t("album.choosePhoto")}/>
    </button>)}</div>
    {photo&&<form onSubmit={e=>{e.preventDefault();void change("/photos/"+photo);}}>
      <img width="100" src={photos.find(x=>x.id===photo)?.thumb_url||album.data.items.find(x=>x.media_id===photo)?.url} alt=""/>
      <input maxLength={500} placeholder={t("album.caption")} value={caption} onInput={e=>setCaption(e.currentTarget.value)}/>
      <button>{t("album.save")}</button>
    </form>}
    {album.data.items.map(p=><figure key={p.media_id}>
      <img src={p.url} style={{maxWidth:"100%"}} alt={p.caption}/>
      <figcaption>#{p.author_id} · {p.caption}</figcaption>
      {p.can_edit&&<div><button onClick={()=>{setPhoto(p.media_id);setCaption(p.caption);}}>{t("album.caption")}</button>
        <button onClick={()=>void change("/photos/"+p.media_id,true)}>{t("album.remove")}</button></div>}
    </figure>)}
    <details><summary>{t("album.history")}</summary>{album.data.history.map(a=><p key={a.id}>#{a.actor_id} · {t("album."+a.action)} · <Time iso={a.created_at}/></p>)}</details>
  </fieldset>;
}
