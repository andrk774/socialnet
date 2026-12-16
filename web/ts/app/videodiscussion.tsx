import {h,Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {Comment,Page,get} from "./api.js";
import {RichText} from "./ui.js";

export interface VideoDiscussion {length:number; seek:(seconds:number)=>void}
const clock=/(?:\d{1,2}:)?[0-5]?\d:[0-5]\d/g;
function seconds(mark:string) {
  return mark.split(":").reduce((n,x)=>n*60+Number(x),0);
}

// Ignore clocks inside URLs, long numbers and malformed timestamps.
export function VideoText({text,video}:{text:string;video?:VideoDiscussion}){
  if(!video)return <RichText text={text}/>;
  let last=0;
  const parts=[];
  for(const m of text.matchAll(clock)){
    const i=m.index!,end=i+m[0].length,t=seconds(m[0]);
    if((i&&!/[\s(\[—–]/.test(text[i-1]))||/[\d:/\p{L}]/u.test(text[end]??"")||t>=video.length)continue;
    parts.push(<RichText text={text.slice(last,i)}/>,<button class="link video-timecode" type="button" onClick={()=>video.seek(t)}>{m[0]}</button>);
    last=end;
  }
  return <>{parts}<RichText text={text.slice(last)}/></>;
}
export function chapters(text:string,length:number){
  const result=new Map<number,string>();
  for(const line of text.split(/\r?\n/)){
    const match=line.trim().match(/^(?:[-•*]\s*)?\[?((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)\]?\s+(?:[-–—]\s*)?(.+)$/);
    if(!match)continue;
    const t=seconds(match[1]);
    if(t<length&&!result.has(t))result.set(t,match[2].trim());
  }
  return Array.from(result).sort((a,b)=>a[0]-b[0]);
}

type Order="first"|"last"|"popular";
// Persist only a per-account comment ID. Re-fetch under current visibility rules.
export function useDiscussionOrder(user:number|undefined,post:number,enabled:boolean){
  const key=enabled&&user?`sn-comment-pin:${user}:${post}`:"";
  const [pin,setPin]=useState(()=>{
    try{const n=key?Number(localStorage.getItem(key)):0;return Number.isSafeInteger(n)&&n>0?n:0}catch{return 0}
  });
  const [temporary,setTemporary]=useState(false);
  const [order,setOrder]=useState<Order>("first");
  function toggle(id:number){
    const next=pin===id?0:id;
    setPin(next);
    if(!key)return;
    try{if(next)localStorage.setItem(key,String(next));else localStorage.removeItem(key);setTemporary(false)}catch{setTemporary(true)}
  }
  async function load(){
    const url=`/posts/${post}/comments`;
    const page=await get<Page<Comment>>(url+"?limit=50");
    if(pin&&page.next_cursor&&pin>page.next_cursor){
      const extra=await get<Page<Comment>>(`${url}?limit=1&after=${pin-1}`).catch(()=>null);
      if(extra?.items[0]?.id===pin)page.items.unshift(extra.items[0]);
    }
    return page;
  }
  function sorted(items:Comment[]){
    if(!enabled)return items;
    return [...items].sort((a,b)=>Number(b.id===pin)-Number(a.id===pin)||
      (order==="popular"?b.likes_count-a.likes_count:0)||(order==="first"?a.id-b.id:b.id-a.id));
  }
  const controls=(more:boolean)=><div class="video-comment-tools">
    <select aria-label="Сортировка комментариев" value={order} onChange={e=>setOrder(e.currentTarget.value as Order)}>
      <option value="first">Сначала ранние</option><option value="last">Сначала новые</option><option value="popular">По популярности</option>
    </select>
    {more&&<small class="muted">Сортируются загруженные комментарии</small>}
    {temporary&&<small role="status">Закрепление действует до обновления страницы</small>}
  </div>;
  return {toggle,pin,load,sorted,controls};
}
