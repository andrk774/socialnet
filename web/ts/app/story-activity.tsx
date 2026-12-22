import {h} from "../vendor/preact/index.js";
import {useState,useEffect} from "../vendor/preact/hooks.js";

export class StoryInputError extends Error {}
export type Activity={kind:string;options:string;date:string};
export const noActivity:Activity={kind:"",options:"",date:""};
const types=["","Вопрос","Викторина","До события","Музыкальное задание","Опрос"];
export function pollChoices(a:Activity){
 if(a.kind!=="Опрос")return undefined;
 const choices=a.options.split("|").map(o=>o.trim());
 if(choices.length<2||choices.length>5||choices.some(o=>!o||Array.from(o).length>60))
   throw new StoryInputError("Укажите от двух до пяти вариантов длиной до 60 символов каждый");
 if(new Set(choices.map(o=>o.toLowerCase())).size!==choices.length)throw new StoryInputError("Варианты должны отличаться");
 return choices;
}
export function makeCaption(text:string,a:Activity){
 if(!a.kind)return text;
 if(!text.trim())throw new StoryInputError("Добавьте вопрос или описание");
 if(a.kind==="Опрос")return text.trim();
 let suffix="";
 if(a.kind===types[2]){
  const choices=a.options.split("|").map(o=>o.trim()).filter(Boolean);
  if(choices.length<2||choices.length>5)throw new StoryInputError("Укажите от двух до пяти вариантов");
  suffix="\n"+choices.join(" | ");
 }else if(a.kind===types[3]){
  const time=Date.parse(a.date);
  if(!(time>Date.now()))throw new StoryInputError("Выберите будущее время");
  suffix="\n"+new Date(time).toISOString();
 }
 const caption=a.kind+" · "+text.trim()+suffix;
 if(caption.length>200)throw new StoryInputError("Сократите подпись и варианты до 200 символов");
 return caption;
}
export function StoryActivity({value:a,change}:{value:Activity;change:(v:Activity)=>void}){
 return <fieldset><label>Активность<select value={a.kind} onChange={e=>change({...noActivity,kind:e.currentTarget.value})}>{types.map(t=><option value={t} key={t}>{t||"Только подпись"}</option>)}</select></label>
 {(a.kind===types[2]||a.kind==="Опрос")&&<label>Варианты через |<input required maxLength={160} value={a.options} onInput={e=>change({...a,options:e.currentTarget.value})}/></label>}
 {a.kind===types[3]&&<label>Время события<input required type="datetime-local" value={a.date} onInput={e=>change({...a,date:e.currentTarget.value})}/></label>}
 {a.kind&&a.kind!=="Опрос"&&a.kind!==types[3]&&<small>Ответы придут вам в сообщениях</small>}{a.kind==="Опрос"&&<small>От 2 до 5 вариантов. В истории видны только итоги голосования.</small>}</fieldset>
}
export function StoryPrompt({caption,answer}:{caption:string;answer?: (s:string)=>void}){
 const [title,options=""]=caption.split("\n"),kind=title.split(" · ")[0];
 const [now,tick]=useState(Date.now());
 const countdown=kind===types[3]&&Number.isFinite(Date.parse(options));
 useEffect(()=>{if(countdown){const t=setInterval(()=>tick(Date.now()),1000);return()=>clearInterval(t)}return},[countdown]);
 if(countdown){
  const left=Math.ceil((Date.parse(options)-now)/1000);
  return <p class="story-caption">{title} · {left>0?Math.floor(left/3600)+" ч "+Math.floor(left%3600/60)+" мин "+left%60+" с":"Событие началось"}</p>
 }
 const choices=kind===types[2]?options.split(" | ").slice(0,5):kind===types[1]?["Мой ответ"]:kind===types[4]?["Мой трек"]:[];
 return <div class="story-caption">{choices.length&&answer?title:caption}
  {answer&&choices.map((s,i)=><button key={i} type="button" onClick={()=>answer(s+(options?"":": "))}>{s}</button>)}</div>
}
