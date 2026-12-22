import {h,Fragment} from "../vendor/preact/index.js";
import {useState,useEffect} from "../vendor/preact/hooks.js";
import {api} from "./api.js";
import {engineering,english,Exercise,Lesson} from "./learn-courses.js";
import {changeLearn,due,notice,readLearn,refreshLearn,shift,streak,today} from "./learn-model.js";

function Books(){
 return <svg viewBox="0 0 180 150" aria-hidden="true" class="ml-art">
  <circle cx="91" cy="78" r="65" fill="#fff" opacity=".11"/>
  <path fill="#ffce68" d="M137 9l5 13 13 5-13 5-5 13-5-13-13-5 13-5zM31 34l3 8 8 3-8 3-3 8-3-8-8-3 8-3z"/>
  <path fill="none" stroke="#98f5d5" stroke-width="2" stroke-dasharray="3 5" d="M23 98C-10 70 66 35 118 42s78 32 36 50"/>
  <g stroke="#123c3a" stroke-linejoin="round" stroke-width="3">
   <path fill="#57dabb" d="M20 80l72 24 67-27-3 29-65 29-72-24z"/>
   <path fill="#fff2cb" d="M22 90l69 23 65-26v11l-65 29-69-23z"/>
   <path fill="#ffbe57" d="M18 76q35-4 73 21 25-23 69-24l4 12-73 29-76-26z"/>
   <path fill="#fff8e8" d="M22 50q40-1 69 30 24-30 66-34l2 33q-35 2-68 28-36-26-70-25z"/>
   <path fill="none" d="M91 80v27m-57-45q24 2 42 17M34 72q16 2 26 8m49-3q19-14 36-17m-31 25q14-10 27-12"/>
  </g>
  <path fill="#79e4c0" d="M91 68Q62 60 59 31q33 3 32 37M92 54q-2-33 24-43 5 28-24 43"/>
 </svg>;
}

function Tutor({item,choice}:{item:Exercise;choice:string}){
 const [text,setText]=useState(""),[busy,setBusy]=useState(false);
 const [controller]=useState(()=>new AbortController());
 useEffect(()=>()=>controller.abort(),[controller]);
 async function ask(){
  if(busy)return;
  setBusy(true);
  const prompt=["Объясни по-русски в двух предложениях и дай один новый пример.",
   "Задание: "+item.prompt,"Выбранный вариант: "+choice,"Верный вариант: "+item.answer,"Основа: "+item.why].join("\n");
  const timeout=setTimeout(()=>controller.abort(),20000);
  try{
   const reply=await api<{text:string}>("POST","/ai/generate",{kind:"chat",prompt},true,controller.signal);
   if(!reply.text?.trim())throw new Error();
   setText(reply.text.trim().slice(0,1200));
  }catch{setText("ИИ сейчас недоступен. Пояснение к заданию приведено выше.");}
  finally{clearTimeout(timeout);setBusy(false);}
 }
 return <div class="ml-tutor">
  {text?<p role="status">{text}</p>:<>
    <button type="button" class="ml-soft" disabled={busy} onClick={ask}>{busy?"Ожидаем ответ…":"Попросить пример у ИИ"}</button>
    <small>По нажатию сервис ИИ получит это задание, ваш вариант и разбор. Возможен расход лимита.</small>
  </>}
 </div>;
}

function Quiz({lesson,owner,end}:{lesson:Lesson;owner:number;end:()=>void}){
 const [step,setStep]=useState(0),[answers,record]=useState<string[]>([]);
 const [error,setError]=useState("");
 const item=lesson.items[step],choice=answers[step];
 const score=answers.filter((a,i)=>lesson.items[i].answer===a).length;
 const [positions]=useState(()=>lesson.items.map(()=>Math.floor(Math.random()*3)));
 const [speaking,speak]=useState(false);
 useEffect(()=>()=>{if(speaking)window.speechSynthesis?.cancel();},[speaking,step]);
 const options=item?[...item.others]:[];
 if(item)options.splice(positions[step],0,item.answer);
 function advance(){
  if(step===lesson.items.length-1){
   const msg=changeLearn(owner,{kind:"lesson",key:lesson.id,day:today(),score});
   if(msg){setError(msg);return;}
  }
  speak(false);setStep(step+1);
 }
 return <section class="ml-card ml-quiz">
   <div class="ml-row"><button class="ml-link" onClick={end}>‹ К курсам</button>
    <small>{item?"Задание "+(step+1)+" из 3":"Урок завершён"}</small></div>
   <progress aria-label="Ответы" max={3} value={answers.length}/>
   {item?<div key={step}>
    <h2>{lesson.title}</h2><p>{lesson.intro}</p>
    <h3>{item.prompt}</h3>
    {item.phrase&&"speechSynthesis" in window&&<button class="ml-soft" lang="ru" disabled={speaking} onClick={()=>{
      const line=new SpeechSynthesisUtterance(item.phrase!);
      line.lang="en-US";line.rate=.86;line.onend=line.onerror=()=>speak(false);speak(true);speechSynthesis.speak(line);
    }}>{speaking?"Слушайте…":"Послушать фразу"}</button>}
    <div class="ml-options">{options.map(o=><button key={o} disabled={!!choice}
      class={!choice?"":o===item.answer?"correct":o===choice?"wrong":""} onClick={()=>record([...answers,o])}>{o}</button>)}</div>
    {choice&&<div class="ml-feedback">
      <div role="status"><strong>{choice===item.answer?"Верно!":"Правильный ответ — "+item.answer}</strong><p>{item.why}</p></div>
      {item.phrase&&<button class="ml-link" onClick={()=>setError(changeLearn(owner,{kind:"word",value:item.phrase!})||"Фраза в словаре")}>+ Фразу в словарь</button>}
      <Tutor item={item} choice={choice}/>
      <button class="ml-primary" onClick={()=>{setError("");advance();}}>{step===2?"Завершить урок":"Дальше →"}</button>
    </div>}
    {error&&<p role="status">{error}</p>}
   </div>:<>
    <h2>Результат · {score} из 3</h2>
    {score===3?<p>Все ответы верны. Урок появится в повторении по расписанию.</p>:<>
     <p>Разберите ошибки. Урок уже доступен для повторения.</p>
     {lesson.items.map((it,i)=>it.answer!==answers[i]&&<p key={i}><b>{it.prompt}</b><br/>{it.answer}. {it.why}</p>)}
    </>}
    <button class="ml-primary" onClick={end}>К курсам</button>
   </>}
 </section>;
}

function Lab(){
 const [term,setTerm]=useState("бэкап"),[expanded,expand]=useState(false);
 const [member,role]=useState(false);
 const [pick,decide]=useState(""),[reversed,swap]=useState(false);
 const docs=[
  ["Резервная копия хранится семь дней.","резервная копия","бэкап"],
  ["Версии файла доступны тридцать дней.","версии","история версий"],
  ["Премии согласует директор.","премии","бонусы"]
 ];
 const correct=docs[1][0];
 const evidence=[docs[0][0],correct];
 if(reversed)evidence.reverse();
 const allowed=docs.filter((_,i)=>i<2||member);
 const hits=allowed.filter(([,literal,synonym])=>term===literal||(expanded&&term===synonym));
 return <section class="ml-card ml-lab">
   <h2>Лаборатория поиска</h2>
   <p>Миниатюрный пример с вымышленными документами. Выберите «бэкап» и включите словарь. Затем проверьте запрос «бонусы» от лица гостя и сотрудника.</p>
   <label>Запрос<select value={term} onChange={e=>setTerm(e.currentTarget.value)}>
    {docs.flatMap(d=>d.slice(1)).map(v=><option key={v}>{v}</option>)}
   </select></label>
   <label><input type="checkbox" checked={expanded} onChange={e=>expand(e.currentTarget.checked)}/> Учитывать синонимы</label>
   <label><input type="checkbox" checked={member} onChange={e=>role(e.currentTarget.checked)}/> Роль сотрудника отдела кадров</label>
   <div role="status" class="ml-feedback"><b>Разрешено документов · {allowed.length}</b>
    {hits.length?hits.map(([t])=><p key={t}>{t}</p>):<p>Подходящих источников нет. Оснований для ответа недостаточно.</p>}
   </div>
   <small>Здесь сравниваются фразы и их синонимы. Настоящие права доступа проверяет сервер. Запросы из примера остаются в браузере.</small>
   <h3>Можно ли доверять первой цитате?</h3>
   <p>Сколько дней доступны версии файла? Выберите фразу, которая отвечает на вопрос.</p>
   <div class="ml-options">{evidence.map(t=><button key={t} class={pick===t?(t===correct?"correct":"wrong"):""}
    onClick={()=>decide(t)}>{t}</button>)}</div>
   <button class="ml-soft" onClick={()=>{swap(!reversed);decide("");}}>Поменять порядок</button>
   {pick&&<p role="status">{pick===correct?"Верно. В этой фразе указан срок для версий файла.":"Это подлинная цитата о резервной копии. Вопрос был о версиях файла."}</p>}
   <details><summary>Что показал локальный опыт с моделью</summary>
    <p>В локальном опыте Qwen2.5 Coder 0.5B выбирала номер фрагмента. В трёх вопросах с двумя вариантами она дала три правильных ответа. После перестановки фрагментов все три ответа оказались ошибочными.</p>
    <p>Проверяйте смысл цитаты и меняйте порядок источников при оценке. Это результаты небольшого опыта с вымышленными данными.</p>
   </details>
 </section>;
}

function Vocabulary({owner,words}:{owner:number;words:string[]}){
 const [value,edit]=useState(""),[msg,say]=useState("");
 return <section class="ml-card">
  <h2>Мой словарь · {words.length} из 300</h2><p>Сохраняйте слова из песен, субтитров или добавляйте свои фразы. Словарь хранится в профиле и в этом браузере.</p>
  <form class="ml-row" onSubmit={e=>{
    e.preventDefault();const result=changeLearn(owner,{kind:"word",value:value.trim()});
    say(result||"Добавлено");if(!result)edit("");
  }}><input maxLength={80} aria-label="Слово или фраза" placeholder="Слово или фраза" value={value} onInput={e=>edit(e.currentTarget.value)}/>
   <button class="ml-primary" disabled={!value.trim()}>Добавить</button></form>
  <small role="status">{msg}</small>
  {words.map(w=><div key={w} class="ml-word"><span>{w}</span>
    <button class="ml-link" aria-label={"Удалить "+w} onClick={()=>say(changeLearn(owner,{kind:"remove",value:w})||"Удалено")}>Удалить</button></div>)}
  <div class="ml-row"><a href="/music">Открыть музыку</a><a href="/videos">Открыть видео</a></div>
 </section>;
}

const tabs=["AI Engineer","Английский","Лаборатория","Словарь"];
export function LearnPage({userId}:{userId:number}){
 const [tab,select]=useState(0),[lesson,start]=useState<Lesson|null>(null);
 const [data,setData]=useState(()=>readLearn(userId));
 const [message,say]=useState("");
 useEffect(()=>{
   function update(){setData(readLearn(userId));}
   function refresh(){refreshLearn(userId);}
   window.addEventListener(notice,update);
   window.addEventListener("online",refresh);
   window.addEventListener("storage",update);
   window.addEventListener("focus",refresh);
   refresh();
   return ()=>{
    window.removeEventListener(notice,update);window.removeEventListener("online",refresh);
    window.removeEventListener("storage",update);window.removeEventListener("focus",refresh);
   };
 },[userId]);
 const p=data.profile,course=tab===1?english:engineering;
 const complete=course.filter(l=>p.lessons[l.id]?.best===3).length;
 const repeat=course.filter(l=>p.lessons[l.id]&&due(p.lessons[l.id]));
 const next=repeat[0]??course.find(l=>!p.lessons[l.id])??course[0];
 const days=streak(p.days),own=p.days.filter(d=>d>=shift(today(),-6)&&d<=today()).length;
 const total=own+data.friendDays;
 const badges=[p.days.length>0&&"Первый урок",days>=3&&"Три дня подряд",p.words.length>=5&&"Пять слов",
   engineering.every(l=>p.lessons[l.id]?.best===3)&&"Знаток RAG",english.every(l=>p.lessons[l.id]?.best===3)&&"Английский старт"].filter(Boolean);
 function open(l:Lesson|null){start(l);window.scrollTo(0,0);}
 return <div class="ml">
  <div class="ml-row ml-head"><h1>Mango Learn</h1><span>Серия · {days} дн.</span></div>
  {lesson?<Quiz lesson={lesson} owner={userId} end={()=>open(null)}/>:<>
   <div class="ml-tabs">{tabs.map((t,i)=><button key={t} aria-pressed={tab===i} onClick={()=>select(i)}>{t}</button>)}</div>
   {tab===3?<Vocabulary owner={userId} words={p.words}/>:tab===2?<Lab/>:<>
    <section class="ml-hero">
     <Books/>
     <small>{tab===0?"AI ENGINEER  /  RAG И LLM":"АНГЛИЙСКИЙ  /  A1"}</small>
     <h2>{next.title}</h2>
     <p>3 задания · около 3 минут</p>
     <button class="ml-primary" onClick={()=>open(next)}>{repeat.length?"Повторить урок":complete===course.length?"Пройти ещё раз":complete?"Продолжить":"Начать урок"} →</button>
    </section>
    <section class="ml-card">
      <div class="ml-row"><h2>Программа курса</h2><b>{complete} из {course.length}</b></div>
      <progress max={course.length} value={complete} aria-label="Освоено уроков"/>
      {course.map((l,i)=>{
       const r=p.lessons[l.id];
       return <button class="ml-unit" key={l.id} onClick={()=>open(l)}>
        <span class={r?.best===3?"done":""}>{r?.best===3?"✓":String(i+1).padStart(2,"0")}</span>
        <span>{l.title}<small>{r?("Лучший результат "+r.best+"/3"+(due(r)?" · Повторить":"")):"3 задания"}</small></span><b>›</b>
       </button>;
      })}
    </section>
   </>}
   <section class="ml-card">
    <h2>Вместе с друзьями</h2>
    <p>Наберите 10 учебных дней за последние 7 дней. У каждого участника засчитывается один день в сутки по UTC.</p>
    <label class="ml-toggle"><input type="checkbox" checked={p.team} onChange={e=>say(changeLearn(userId,{kind:"team",value:e.currentTarget.checked}))}/>
    Учитывать мои дни в общей сумме взаимных друзей</label>
    {p.team&&<p><b>{total>=10?"Цель достигнута!":total+" из 10"}</b> · Ваш вклад {own} · Друзья {data.friendDays}</p>}
    {message&&<small role="alert">{message}</small>}
    <h3>Достижения</h3>
    <div class="ml-badges">{badges.length?badges.map(b=><span key={String(b)}>✦ {b}</span>):<small>Завершите урок, чтобы получить первый значок.</small>}</div>
   </section>
  </>}
  <div class="ml-row ml-sync"><small role="status">{data.message}</small><button class="ml-link" onClick={()=>refreshLearn(userId)}>Синхронизировать</button></div>
 </div>;
}
