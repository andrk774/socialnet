import { Travel } from "./travel.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, del, post, saveFile, upload, Photo, Route } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
import { RouteCard } from "./routes.js";

interface Team {
  role:string; members:{user_id:number;role:string}[];
  items:{id:number;kind:string;body:string;state:string;author_id:number;photo_id:string|null}[];
  gpx_url:string;
}

export function TeamLinks(){
  useLocale();
  const list=useLoad(()=>get<{items:{id:string;title:string}[]}>("/route-teams"),[]);
  return <details><summary>{t("team.title")}</summary><ErrorLine error={list.error}/>
    {list.data?.items.map(r=><p key={r.id}><a href={"/routes/"+r.id+"/team"}>{r.title}</a></p>)}
  </details>;
}

export function RouteTeam({id}:{id:string}) {
  useLocale();
  const path="/routes/"+encodeURIComponent(id);
  const route=useLoad(()=>get<Route>(path),[path]);
  const data=useLoad(()=>get<Team>(path+"/team"),[path]);
  const [user,setUser]=useState(""),[role,setRole]=useState("viewer");
  const [body,setBody]=useState(""),[kind,setKind]=useState("report");
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  async function act(fn:()=>Promise<unknown>){
    if(busy)return;
    setBusy(true);setError(null);
    try{await fn();data.reload();}catch(e){setError(e);}finally{setBusy(false);}
  }
  const team=data.data;
  if(!team||data.error)return <ErrorLine error={data.error}/>;
  const owner=team.role==="owner";
  return <section class="card">
    <h1>{t("team.title")}</h1>
    {route.data&&<RouteCard route={route.data}/>}
    <ErrorLine error={error||route.error}/>
    <button onClick={()=>void saveFile(team.gpx_url,"route.gpx").catch(setError)}>GPX</button>
    <Travel key={path} path={path} items={team.items} edit={team.role!=="viewer"} reload={data.reload}/>
    <fieldset disabled={busy}>
      {owner&&<form onSubmit={e=>{e.preventDefault();void act(()=>put(path+"/team/members/"+user,{role}));}}>
        <input type="number" min="1" required placeholder={t("album.user")} value={user} onInput={e=>setUser(e.currentTarget.value)}/>
        <select value={role} onChange={e=>setRole(e.currentTarget.value)}>
          <option value="viewer">{t("team.viewer")}</option><option value="editor">{t("team.editor")}</option>
        </select><button>{t("team.assign")}</button>
      </form>}
      {team.members.map(m=><p key={m.user_id}>#{m.user_id} · {t("team."+m.role)} {owner&&<button onClick={()=>void act(()=>del(path+"/team/members/"+m.user_id))}>{t("album.revoke")}</button>}</p>)}
      {team.role!=="viewer"&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;void act(async()=>{
        const photo=kind==="report"&&file?await upload<Photo>("/media",file):null;
        await post(path+"/team",{kind,body,photo_id:photo?.id??null});
        setBody("");setFile(null);form.reset();
      });}}>
        <select value={kind} onChange={e=>{setKind(e.currentTarget.value);setFile(null);}}>
          <option value="report">{t("team.report")}</option><option value="proposal">{t("team.proposal")}</option>
        </select>
        <textarea required maxLength={10000} value={body} aria-label={t("team."+kind)} onInput={e=>setBody(e.currentTarget.value)}/>
        {kind==="report"&&<input type="file" accept="image/jpeg,image/png" onChange={e=>setFile(e.currentTarget.files?.[0]??null)}/>}
        <button>{t("team.submit")}</button>
      </form>}
      {["proposal","report"].map(type=><section key={type}>
        <h2>{t("team."+type)}</h2>
        {team.items.filter(x=>x.kind===type).map(x=><article key={x.id}>
          <small>#{x.author_id} · {t("team."+x.state)}</small>
          <p style={{whiteSpace:"pre-wrap"}}>{x.body}</p>
          {x.photo_id&&<img style={{maxWidth:"100%"}} src={"/media/"+x.photo_id+"/full?acl=2"} alt=""/>}
          {owner&&["approved","rejected","draft"].filter(v=>v!==x.state).map(state=><button onClick={()=>void act(()=>put(path+"/team/entries/"+x.id,{state}))}>{t("team.to"+state)}</button>)}
        </article>)}
      </section>)}
    </fieldset>
  </section>;
}
