import {h, Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {RoomState, RoomAction, list} from "./conference-types.js";

const headings = {idea:"Идеи",decision:"Решения",task:"Задачи"};
export type CardKind=keyof typeof headings;
export interface MeetingCard {id:number; author:number; name:string; kind:CardKind; text:string; done:boolean; zone:number}

export function meetingNotes(room:RoomState,zone:number) {
 const lines=[room.title,list(room.zones).find(z=>z.id===zone)?.name||"Общий зал"];
 const messages=list(room.chat).filter(m=>m.zone===zone);
 const cards=list(room.board).filter(c=>c.zone===zone);
 const marked={decision:/^(решено|решили|договорились|итог|решение)(?=\s|[:.,!—–-]|$)/i,task:/^(сделать|задача|нужно|поручение|срок)(?=\s|[:.,!—–-]|$)/i,idea:/^(идея|предлагаю)(?=\s|[:.,!—–-]|$)/i};
 const picked=new Set<number>();
 for(const kind of ["decision","task","idea"] as const){
  const entries=cards.filter(c=>c.kind===kind).map(c=>(kind==="task"?(c.done?"[✓] ":"[ ] "):"")+c.text+" — "+c.name);
  for(const m of messages)if(marked[kind].test(m.text.trim())){
   entries.push(m.text+" — "+m.name);picked.add(m.id);
  }
  if(entries.length)lines.push("",headings[kind],...entries.map(s=>"• "+s));
 }
 const recent=messages.filter(m=>!picked.has(m.id)).slice(-5);
 if(recent.length)lines.push("","Последние сообщения",...recent.map(m=>m.name+" · "+m.text));
 return lines.length>2?lines.join("\n"):"";
}

export function MeetingBoard({room,zone,user,act}:{room:RoomState;zone:number;user:number;act:(a:RoomAction)=>Promise<unknown>}) {
 const [kind,setKind]=useState<CardKind>("idea"),[text,setText]=useState(""),[busy,setBusy]=useState(false);
 const [key,setKey]=useState(crypto.randomUUID());
 async function add(){
  if(busy||!text.trim())return;
  setBusy(true);
  try{await act({action:"board_add",type:kind,text:text.trim(),key,zone});setText("");setKey(crypto.randomUUID())}
  catch{/* error is shown by the conference */}finally{setBusy(false)}
 }
 return <>
  <p>Карточки видны участникам этого зала. Они войдут в итоги встречи.</p>
  <form onSubmit={e=>{e.preventDefault();void add()}}>
   <select aria-label="Тип карточки" value={kind} disabled={busy} onChange={e=>{setKind(e.currentTarget.value as CardKind);setKey(crypto.randomUUID())}}>
    <option value="idea">Идея</option><option value="decision">Решение</option><option value="task">Задача</option>
   </select>
   <textarea aria-label="Текст карточки" placeholder="Запишите мысль…" maxLength={320} rows={3} required disabled={busy} value={text} onInput={e=>{setText(e.currentTarget.value);setKey(crypto.randomUUID())}}/>
   <button class="conf-primary" disabled={busy||!text.trim()}>Добавить карточку</button>
  </form>
  {list(room.board).slice().reverse().map(c=><article class={'meeting-card '+c.kind} key={c.id}>
    <small>{headings[c.kind]} · {c.name}</small>
    <div>{c.done?<s>{c.text}</s>:c.text}</div>
    {(user===room.owner||user===c.author)&&<div class="meeting-buttons">
      {c.kind==="task"&&<button onClick={()=>void act({action:"board_done",target:c.id,value:!c.done,zone}).catch(()=>{})}>{c.done?"Вернуть в работу":"Готово"}</button>}
      <button onClick={()=>void act({action:"board_delete",target:c.id,zone}).catch(()=>{})}>Убрать</button>
    </div>}
  </article>)}
 </>
}

export function MeetingNotes({text}:{text:string}){
 const [copied,setCopied]=useState("");
 return <>
  <p>Черновик формируется на устройстве из карточек и чата этого зала. Для выделения договорённостей начинайте сообщения со слов «Решили», «Задача» или «Идея». Аудио и субтитры не используются.</p>
  {text?<><pre class="meeting-notes">{text}</pre>
  <button onClick={async()=>{try{await navigator.clipboard.writeText(text);setCopied(text)}catch{setCopied("error")}}}>{copied===text?"Скопировано":"Скопировать итоги"}</button>
  {copied==="error"&&<p role="alert">Буфер обмена недоступен. Выделите и скопируйте текст.</p>}
  <button onClick={()=>{const url=URL.createObjectURL(new Blob([text],{type:"text/plain;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Итоги встречи.txt";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)}}>Сохранить TXT</button>
  </>:<p>Добавьте карточку или напишите сообщение в чате.</p>}
 </>
}
