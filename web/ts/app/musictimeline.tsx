import { h } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { duration } from "./ui.js";
const styles=[["line","Обычная линия"],["wave","Синусоидальная волна"],["spectrum","Звуковой спектр"],["glow","Светящийся ползунок"],["gradient","Градиентная полоса"],["pulse","Импульсная волна"]] as const;
type Style=typeof styles[number][0];
const wave="M-100 24 Q-87.5 4 -75 24 T-50 24 T-25 24 T0 24 T25 24 T50 24 T75 24 T100 24 T125 24 T150 24 T175 24 T200 24 T225 24 T250 24 T275 24 T300 24 T325 24 T350 24 T375 24 T400 24 T425 24 T450 24 T475 24 T500 24";
const pulse="M-100 24h130l10-10 10 22 10-12h40l10-18 10 36 10-18h40l10-10 10 22 10-12h40l10-18 10 36 10-18h40l10-10 10 22 10-12h90";
function TimelineArt({style,pct}:{style:Style;pct:number}){
 const id=useId().replace(/[^a-z0-9]/gi,"");
 return <div class="music-visualizer-art" aria-hidden="true" style={{"--progress":pct+"%"}}>
 {(style==="wave"||style==="pulse")?<svg viewBox="0 0 400 48" width="400" height="48" fill="none" stroke="currentColor" stroke-width="2" preserveAspectRatio="none"><defs><clipPath id={id+"clip"}><rect width={pct*4} height="48"/></clipPath></defs><g class="wave-track"><path d={style==="pulse"?pulse:wave}/></g><g clip-path={`url(#${id}clip)`}><g class="wave-fill"><path d={style==="pulse"?pulse:wave}/></g></g></svg>:style==="spectrum"?<div class="spectrum-bars">{Array.from({length:48},(_,i)=><i key={i} class={i/48*100<=pct?"played":""} style={{"--bar":((i*13)%29+9)+"px","--delay":-(i%7)*.13+"s"}}/>)}</div>:<div class="timeline-rail"><span/></div>}
 <span class="timeline-thumb"/></div>;
}
export function MusicAnimationPicker(){
 const [style,setStyle]=useState<Style>(()=>{try{const value=localStorage.getItem("sn-player-animation");return styles.some(x=>x[0]===value)?value as Style:"wave"}catch{return "wave"}});
 const [visible,setVisible]=useState(!document.hidden);
 useEffect(()=>{const changed=()=>setVisible(!document.hidden);document.addEventListener("visibilitychange",changed);return()=>document.removeEventListener("visibilitychange",changed)},[]);
 return <div class="deck-animation-options" role="group" aria-label="Анимация плеера">{styles.map(([key,name])=><button key={key} type="button" aria-pressed={style===key} onClick={()=>{setStyle(key);try{localStorage.setItem("sn-player-animation",key)}catch{}window.dispatchEvent(new CustomEvent("sn-player-animation-change",{detail:key}));}}><span class="animation-option-heading"><span>{name}</span><span class="animation-check" aria-hidden="true">{style===key?"✓":""}</span></span><span class="music-visualizer animation-preview" data-style={key} data-playing={visible?"true":"false"} aria-hidden="true"><span class="music-visualizer-track"><TimelineArt style={key} pct={58}/></span></span></button>)}</div>;
}
export function MusicTimeline({elapsed,length,paused,seek,showStyleControl=true}:{elapsed:number;length:number;paused:boolean;seek:(time:number)=>void;showStyleControl?:boolean}){
 const [style,setStyle]=useState<Style>(()=>{try{const value=localStorage.getItem("sn-player-animation");return styles.some(x=>x[0]===value)?value as Style:"wave"}catch{return "wave"}});
 const [visible,setVisible]=useState(!document.hidden);
 useEffect(()=>{if(!document.getElementById("music-animation-styles")){const link=document.createElement("link");link.id="music-animation-styles";link.rel="stylesheet";link.href="/static/music-animation.css";document.head.append(link)}const changed=(event:Event)=>{try{const value=(event as CustomEvent<string>).detail||localStorage.getItem("sn-player-animation");if(styles.some(x=>x[0]===value))setStyle(value as Style)}catch{}};window.addEventListener("sn-player-animation-change",changed);const visibility=()=>setVisible(!document.hidden);document.addEventListener("visibilitychange",visibility);return()=>{document.removeEventListener("visibilitychange",visibility);window.removeEventListener("sn-player-animation-change",changed)}},[]);
 const max=Number.isFinite(length)&&length>0?length:0;
 const value=Math.min(max,Math.max(0,Number.isFinite(elapsed)?elapsed:0)),pct=max?value/max*100:0;
 return <div class="music-visualizer" data-style={style} data-playing={!paused&&visible&&max>0?"true":"false"}>
 <div class="music-visualizer-track">
 <TimelineArt style={style} pct={pct}/>
 <input type="range" min={0} max={max||1} step={.1} value={value} disabled={!max} aria-label="Позиция воспроизведения" aria-valuetext={`${duration(value)} из ${duration(max)}`} onInput={e=>seek(Number(e.currentTarget.value))}/>
 </div>
 {showStyleControl&&<label class="music-animation-choice">Анимация<select aria-label="Анимация плеера" value={style} onChange={e=>{const next=e.currentTarget.value as Style;setStyle(next);try{localStorage.setItem("sn-player-animation",next);window.dispatchEvent(new Event("sn-player-animation-change"))}catch{}}}>{styles.map(([key,name])=><option value={key}>{name}</option>)}</select></label>}
 {style==="spectrum"&&<small class="spectrum-note">Декоративный спектр — не измерение частот аудио.</small>}
 </div>;
}
