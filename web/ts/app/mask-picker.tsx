import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {maskCatalog} from "./mask-art.js";
import {drawAtEyes} from "./mask-renderer.js";
import {liveKey,liveEmoji} from "./face-overlay.js";

import {getMaskLook,setMaskLook,maskLookEvent,maskLooks,MaskLook} from "./mask-style.js";

type Item = {id:string;value:string;label:string;group:string};
const photos:Item[]=maskCatalog.map(([id,label,group])=>({id,label,group,value:id}));
const live:Item[]=[
 ...photos.map(item=>({...item,value:liveKey(item.id),label:item.id==="cat"?"Ушки":item.label})),
 ...liveEmoji.map(([id,label])=>({id,value:id,label:label+" · эмодзи",group:"Эмодзи"}))
];
const previews=new Map<string,string>();
// Only draw synthetic faces for previews, even when the camera is available.
function thumbnail(id:string,look:MaskLook){
 const key=id+":"+look;
 const cached=previews.get(key);
 if(cached)return cached;
 const canvas=document.createElement("canvas");
 canvas.width=canvas.height=192;
 const c=canvas.getContext("2d");
 if(!c)return "";
 c.translate(96,108);c.scale(106,106);
 const bg=c.createLinearGradient(0,-.5,0,.63);
 bg.addColorStop(0,"#efd0bd");bg.addColorStop(1,"#b98979");
 c.fillStyle=bg;c.beginPath();c.ellipse(0,.07,.49,.58,0,0,2*Math.PI);c.fill();
 c.fillStyle="#4f3040";
 for(const x of [-.19,.19]){
  c.beginPath();c.ellipse(x,0,.036,.057,0,0,2*Math.PI);c.fill();
 }
 c.lineCap="round";c.strokeStyle="#873e49";c.lineWidth=.034;
 c.beginPath();c.moveTo(-.12,.25);c.quadraticCurveTo(0,.36,.12,.25);c.stroke();
 drawAtEyes(c,id,look);
 const url=canvas.toDataURL();
 previews.set(key,url);
 return url;
}
function Preview({id,look}:{id:string;look:MaskLook}){
 const ref=useRef<HTMLImageElement>(null);
 useEffect(()=>{
  const image=ref.current!;
  const show=()=>{image.src=thumbnail(id,look)};
  if(!window.IntersectionObserver){show();return}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(e=>e.isIntersecting)){show();observer.disconnect()}
  },{rootMargin:"90px"});
  observer.observe(image);
  return()=>observer.disconnect();
 },[id,look]);
 return <img ref={ref} width={76} height={76} alt="" draggable={false}/>;
}

type Props={mode:"photo"|"conference"|"camera";value:string;select:(id:string)=>void};
export function MaskPicker({mode,value,select}:Props){
 const [group,filter]=useState("Все"),[query,search]=useState("");
 const [look,updateLook]=useState<MaskLook>(getMaskLook);
 useEffect(()=>{const changed=()=>updateLook(getMaskLook());window.addEventListener(maskLookEvent,changed);return()=>window.removeEventListener(maskLookEvent,changed)},[]);
 const grid=useRef<HTMLDivElement>(null);
 const items=mode==="photo"?photos:live;
 const groups=[...new Set(items.map(m=>m.group))];
 const none=mode==="photo"?"none":"";
 const name=(label:string)=>mode==="conference"?"Маска · "+label:label;
 const normalize=(s:string)=>s.toLowerCase().replaceAll("ё","е");
 const phrase=normalize(query.trim());
 const visible=items.filter(m=> (!phrase?group==="Все"||m.group===group:normalize(m.label+" "+m.group).includes(phrase)));
 const active=items.find(m=>m.value===value);
 useEffect(()=>{grid.current?.scrollTo(0,0)},[group,query]);
 return <section class={"mask-picker mask-"+mode} aria-label="Каталог масок">
  <div class="mask-toolbar">
   {mode==="camera"?<select aria-label="Маска камеры" value={value}
    onChange={e=>{const key=e.currentTarget.value;select(key);filter(items.find(m=>m.value===key)?.group??"Все")}}>
    <option value="">Без маски</option>
    {groups.map(g=><optgroup key={g} label={g}>{items.filter(m=>m.group===g).map(m=><option key={m.id} value={m.value}>{m.label}</option>)}</optgroup>)}
   </select>:<strong>{active?.label||"Маски"}</strong>}
   <button class="mask-clear" type="button" aria-label={name("Без маски")} aria-pressed={value===none}
    onClick={()=>select(none)}>Без маски</button>
  </div>
  <div class="mask-looks" role="group" aria-label="Оформление масок">{maskLooks.map(item=><button type="button" key={item.id} aria-pressed={look===item.id} title={item.detail} onClick={()=>setMaskLook(item.id)}>{item.label}</button>)}</div>
  {mode!=="camera"&&<input type="search" placeholder="Поиск маски" aria-label="Поиск маски" value={query}
   onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}} onInput={e=>search(e.currentTarget.value)}/>}
  <div class="mask-groups" role="group" aria-label="Категории масок">
   {["Все",...groups].map(g=><button type="button" key={g} aria-label={"Категория · "+g}
    aria-pressed={!phrase&&group===g} onClick={()=>{filter(g);search("")}}>{g}</button>)}
  </div>
  <div class="story-mask-options" ref={grid}>
   {visible.map(m=><button type="button" key={m.id} aria-label={name(m.label)} title={m.label}
    aria-pressed={value===m.value} onClick={()=>select(m.value)}>
    {m.group==="Эмодзи"?<span class="mask-glyph" aria-hidden="true">{m.id}</span>:<Preview id={m.id} look={look}/>}
    <span>{m.label.replace(" · эмодзи","")}</span>
   </button>)}
   {!visible.length&&<p role="status">Ничего не найдено. Проверьте название или выберите категорию.</p>}
  </div>
 </section>
}
