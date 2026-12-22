import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {me} from "./session.js";
import {changeLearn} from "./learn-model.js";

type Line={from?:number;text:string};
type Props={source:"песне"|"видео";lines:Line[];seek?:(n:number)=>void};

export function LearnMedia({source,lines,seek}:Props){
  const [open,setOpen]=useState(false);
  if(!lines.length)return null;
  return <details class="ml-media" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Учить слова по {source}</summary>
    {open&&<Cloze lines={lines} seek={seek}/>}
  </details>;
}

function Cloze({lines,seek}:Omit<Props,"source">){
  const [i,next]=useState(0);
  const [answer,choose]=useState("");
  const [status,say]=useState("");
  const choices=lines.slice(0,1000).flatMap(line=>{
    const text=line.text.trim();
    const words=text.match(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g)?.filter(w=>w.length>=3&&w.length<=40);
    return text.length<=180&&words?.length?[{...line,text,words}]:[];
  });
  if(!choices.length)return <p>Для тренировки нужны строки с английскими словами.</p>;
  const row=choices[i%choices.length],word=row.words[Math.floor(i/choices.length)%row.words.length];
  const words=Array.from(new Set([word,...row.words,"today","listen","again"])).slice(0,3).sort();
  return <div class="ml-practice">
    <small>Вставьте слово · {i%choices.length+1} из {choices.length}</small>
    <strong lang="en">{answer?row.text:row.text.replace(word,"_____")}</strong>
    <div>{words.map(w=><button type="button" class="ghost" key={w} disabled={!!answer} onClick={()=>choose(w)}>{w}</button>)}</div>
    {seek&&typeof row.from==="number"&&<button type="button" class="ghost" onClick={()=>seek(row.from!)}>Послушать фрагмент</button>}
    {answer&&<div><p role="status">{word===answer?"Верно!":"Пропущено слово "+word}</p>
      <button type="button" class="ghost" onClick={()=>{
        const owner=me()?.id;
        say(owner?changeLearn(owner,{kind:"word",value:word})||"Добавлено в словарь":"Войдите в SocialNet для сохранения");
      }}>В словарь · {word}</button>
      <button type="button" class="ghost" onClick={()=>{choose("");say("");next(i+1);}}>Дальше</button>
      <small role="status">{status}</small></div>}
    <a href="/learn">Открыть Mango Learn</a>
  </div>;
}
