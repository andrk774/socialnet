import { celebrate } from "./socialmotion.js";
import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,Post,PostVideo,Page,fullName} from "./api.js";
import {me} from "./session.js";
import {Video} from "./posts.js";
import {duration,ErrorLine,useLoad} from "./ui.js";
import {reasonText} from "./feedprefs.js";
import {autoChapters} from "./discoverytools.js";
import {transcript} from "./videopanel.js";
import {VideoDiscussion,chapters} from "./videodiscussion.js";

type Relation={my_role?:string;visibility?:string;relationship?:{status:string;i_blocked:boolean}};
export function FollowSource({item}:{item:Post}){
  const community=item.community,author=item.author;
  const own=!community&&me()?.id===author.id;
  const relation=useLoad(()=>own?Promise.resolve(null):get<Relation>(community?`/communities/${community.id}`:`/users/by-username/${encodeURIComponent(author.username)}`),[community?.id,author.id,own]);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const data=relation.data,status=data?.relationship?.status;
  if(!data||own||data.relationship?.i_blocked)return null;
  if(community?data.my_role:status==="friends"||status==="request_sent")return <span class="video-followed">В подписках</span>;
  if(community?data.visibility!=="open":status!=="none"&&status!=="request_received")return null;
  async function follow(){
    if(busy)return;
    setBusy(true);setError(null);
    try{
      if(community){
        await post(`/communities/${community.id}/join`);
        celebrate("subscriptions");
        relation.reload();
      }else{
        const result=await post<{status:string}>(`/users/${author.id}/friend`);
        celebrate("friends");
        relation.set({relationship:{status:result.status,i_blocked:false}});
      }
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  return <div class="video-follow"><button type="button" class="chip" disabled={busy} onClick={()=>void follow()}>{community?"Подписаться":status==="request_received"?"Принять заявку в друзья":"Подписаться и добавить в друзья"}</button><ErrorLine error={error}/></div>;
}

export function ChapterList({text,video,player,captions=""}:{text:string;captions?:string;video:VideoDiscussion;player:()=>HTMLVideoElement|null}){
  const manual=chapters(text,video.length);
  const list=manual.length?manual:autoChapters(transcript(captions),video.length);
  const [time,setTime]=useState(0);
  useEffect(()=>{
    const el=player();
    if(!el||!list.length)return;
    const update=()=>setTime(Math.floor(el.currentTime));
    update();el.addEventListener("timeupdate",update);
    return ()=>el.removeEventListener("timeupdate",update);
  },[player,list.length]);
  if(!list.length)return null;
  return <nav class="video-chapters" aria-label="Главы видео"><strong>{manual.length?"Главы":"Главы по субтитрам"}</strong>
    <div>{list.map(([t,label],i)=><button type="button" key={t} aria-current={time>=t&&time<(list[i+1]?.[0]??Infinity)?"true":undefined} onClick={()=>video.seek(t)}>
      <time>{duration(t)}</time><span>{label}</span>
    </button>)}</div>
  </nav>;
}

function NextVideo({id,open,dismiss}:{id:string;open:(v:PostVideo)=>void;dismiss:()=>void}){
  const data=useLoad(()=>get<Page<Post>>("/video-feed?mode=recommended&limit=12"),[id]);
  const candidate=data.data?.items.flatMap(p=>p.videos.map(v=>({p,v}))).find(x=>x.v.id!==id&&(x.v.mp4_url||x.v.hls_url));
  if(!candidate&&!data.error)return null;
  return <aside class="video-up-next" aria-label="Следующее видео" role="status">
    <div><strong>Смотреть дальше</strong><button class="link" type="button" onClick={dismiss}>Закрыть</button></div>
    {candidate&&<button class="video-up-next-item" type="button" onClick={()=>open(candidate.v)}>
      {candidate.v.poster_url&&<img src={candidate.v.poster_url} alt=""/>}
      <span><strong>{candidate.v.title}</strong><small>{candidate.p.community?.name??fullName(candidate.p.author)} · {duration(candidate.v.duration_sec)}</small>
        {candidate.p.recommendation_reason&&<small>{reasonText(candidate.p.recommendation_reason)}</small>}</span>
    </button>}
    <ErrorLine error={data.error} retry={data.reload}/>
  </aside>;
}

export function JourneyPlayer({selected,start,open,onView}:{selected:PostVideo;start:number;open:(v:PostVideo)=>void;onView:()=>void}){
  const host=useRef<HTMLDivElement>(null),viewed=useRef(false);
  const [ended,setEnded]=useState(false);
  useEffect(()=>{
    const root=host.current;if(!root)return;
    const el=root.querySelector("video");
    const position=()=>{if(el)el.currentTime=start};
    if(start>0&&start<selected.duration_sec&&el){
      if(el.readyState>0)position();
      else{
        el.addEventListener("loadedmetadata",position,{once:true});
        el.preload="metadata";el.load();
      }
    }
    const finish=()=>setEnded(true);
    root.addEventListener("ended",finish,true);
    return ()=>{root.removeEventListener("ended",finish,true);el?.removeEventListener("loadedmetadata",position)};
  },[selected.id,start]);
  return <div class="video-journey" ref={host}>
    {ended&&<NextVideo id={selected.id} open={open} dismiss={()=>setEnded(false)}/>}
    <Video key={selected.id} src={selected.hls_url} mp4={selected.mp4_url} poster={selected.poster_url} title={selected.title} onPlay={()=>{
      setEnded(false);
      if(!viewed.current){viewed.current=true;onView()}
    }}/>
  </div>;
}
