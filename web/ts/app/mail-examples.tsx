// Public, offline examples. Nothing here depends on an account, SMTP or the outbox.
import {h,render} from "../vendor/preact/index.js";
import {useState,useEffect} from "../vendor/preact/hooks.js";

interface Example {
 id:string; name:string; subject:string; category:string; title:string; intro:string;
 cards:[string,string,string,string?][]; action:string; second?:string;
 reason:string; optional:boolean;
}
const samples:Example[]=[
 {id:"week",name:"Подборка недели",subject:"Где увидеть звёзды и встретить рассвет",category:"Подборка недели",title:"Два маршрута на выходные",
 intro:"В ваших сообществах обсуждают, куда выбраться за город. Вот две записи, которые читатели чаще всего сохраняли на этой неделе.",
 cards:[["НН","Ночное небо","Как найти Орион вдали от фонарей. Карта на декабрь и три точки для наблюдений.","86 отметок «Нравится» · 12 комментариев"],
 ["ПР","Пешком по региону","Встречаем рассвет на Чёрной скале. Фотографии тропы и маршрут до смотровой площадки.","52 отметки «Нравится» · 9 комментариев"]],
 action:"Открыть подборку",reason:"Вы подписались на еженедельную подборку сообществ.",optional:true},
 {id:"people",name:"Рекомендации людей",subject:"Вам могут быть интересны Анна и Михаил",category:"Знакомства по интересам",title:"С кем пойти в поход?",
 intro:"Вы состоите в клубе «Пешком по региону». Эти участники тоже ходят по Южному Уралу.",
 cards:[["АК","Анна Крылова","Снимает пейзажи и собирает маршруты для начинающих.","3 общих друга"],
 ["МЗ","Михаил Зорин","Организует однодневные походы по выходным.","2 общих сообщества"]],
 action:"Посмотреть профили",reason:"Вы включили рекомендации людей по общим интересам.",optional:true},
 {id:"likes",name:"Реакции на запись",subject:"Анне и ещё 7 людям понравилась ваша запись",category:"Реакции",title:"Ваша запись собрала 8 отметок «Нравится»",
 intro:"Анна Крылова, Михаил Зорин и ещё 6 человек оценили вашу публикацию.",
 cards:[["8","Утро на озере","Успели к самому рассвету. Делюсь фотографиями и тропой, по которой мы дошли до берега.","8 реакций · 2 комментария"]],
 action:"Посмотреть запись",reason:"Вы включили письма о реакциях на ваши публикации.",optional:true},
 {id:"account",name:"Смена имени",subject:"В SocialNet изменилось ваше имя пользователя",category:"Учётная запись",title:"Имя пользователя изменено",
 intro:"Теперь ваш профиль открывается под именем @lena.trail. Используйте новое имя при следующем входе по логину.",
 cards:[["Л","@lena.trail","Прежнее имя — @lena.photo.","14 декабря 2026, 18:45 МСК"]],
 action:"Проверить активные сеансы",second:"Связаться с поддержкой",
 reason:"Это служебное уведомление об изменении аккаунта. Если вы не меняли имя, откройте SocialNet самостоятельно, проверьте активные сеансы и смените пароль.",optional:false},
 {id:"receipt",name:"Чек за покупку",subject:"Электронный чек по заказу № 1042",category:"Покупка",title:"Ваш чек готов",
 intro:"Магазин «Север» подтвердил оплату заказа. Чек можно открыть в истории покупок.",
 cards:[["01","Термокружка, 350 мл","1 шт. · Заказ № 1042","Оплачено 890 ₽"]],
 action:"Открыть чек",second:"Перейти к заказу",reason:"Уведомление о покупке. Данные вымышлены. Образец письма не является кассовым чеком.",optional:false},
 {id:"bonus",name:"Начисление бонусов",subject:"На ваш счёт зачислено 45 бонусов",category:"Программа лояльности",title:"У вас теперь 120 бонусов",
 intro:"За заказ № 1042 магазин «Север» начислил ещё 45 бонусов. Они уже на счёте.",
 cards:[["+45","Бонусы за покупку","При следующем заказе выберите «Списать бонусы».","Доступны до 14 марта 2027 года"]],
 action:"Проверить баланс",reason:"Вы подписаны на новости программы лояльности.",optional:true},
 {id:"event",name:"Приглашение",subject:"20 декабря учимся снимать зимний пейзаж",category:"Встречи клуба",title:"Фотопрогулка у озера",
 intro:"Приглашаем вас на утреннюю прогулку с фотографом Анной Крыловой. Подойдёт даже камера телефона.",
 cards:[["20","Воскресенье, 20 декабря","Встречаемся у входа в парк в 09:30 по местному времени.","Участие бесплатное · 90 минут"],
 ["АБ","Что будем снимать","Поймаем мягкий свет на снегу и отражения деревьев во льду. В конце обсудим по одному кадру каждого участника."]],
 action:"Посмотреть программу",second:"Написать организатору",reason:"Вы подписаны на приглашения клуба «Пешком по региону».",optional:true},
 {id:"update",name:"Обновление Android",subject:"Обновление SocialNet для Android",category:"Новая версия",title:"Что изменилось в плеере",
 intro:"Теперь можно остановить музыку в конце трека. Для долгих поездок в таймере появились ещё два варианта.",
 cards:[["45","Таймер на 45 и 90 минут","Откройте настройки плеера и выберите удобное время."],
 ["✓","Больше места для музыки","Плеер убирает остатки прерванных загрузок. Треки, скачанные вручную, сохраняются."]],
 action:"Как проверить обновление",reason:"Вы подписаны на новости о версиях SocialNet. Проверяйте доступность обновления в самом приложении.",optional:true}
];

const optionalLinks=["Настройки писем","Отписаться"];
function plainContent(s:Example){
 return ["SocialNet · Образец письма",s.category,s.title,s.intro,
  ...s.cards.map(([,head,body,stat])=>[head,body,stat].filter(Boolean).join("\n")),
  s.action,s.second,s.reason,...(s.optional?optionalLinks:[]),"Демонстрация. Действия отключены."].filter(Boolean).join("\n\n");
}
function Letter({s}:{s:Example}){
 return <article class="letter" lang="ru" aria-label="Письмо SocialNet">
  <table role="presentation" class="inner" width="100%"><tbody><tr><td class="padded">
   <p class="word"><span class="sign">S</span>SocialNet</p>
   <p class="tagline">{s.category}</p><h3 class="headline">{s.title}</h3>
   <p class="intro">{s.intro}</p>
   {s.cards.map(([icon,title,description,metric],i)=><div key={title} class={"tile "+(i?"violet":s.id==="bonus"||s.id==="receipt"?"green":"")}>
     <table role="presentation" class="inner" width="100%"><tbody><tr>
       <td class="initials" width="48" aria-hidden="true"><b>{icon}</b></td>
       <td class="details"><h4 class="cardtitle">{title}</h4><p class="description">{description}</p>
        {metric&&<p class="metric">{metric}</p>}</td>
     </tr></tbody></table>
   </div>)}
   <a class="action" href="#demo">{s.action}</a>
   {s.second&&<a class="second" href="#demo">{s.second}</a>}
   <div class="footer">{s.reason}
    {s.optional&&<div>{optionalLinks.map(t=><a key={t} class="footlink" href="#demo">{t}</a>)}</div>}
   </div>
  </td></tr></tbody></table>
 </article>;
}

// Preserve presentation in clients that discard stylesheets. Export inert samples only.
function letterHTML(){
 const source=document.querySelector<HTMLElement>(".letter")!;
 const copy=source.cloneNode(true) as HTMLElement;
 const sheet=document.querySelector<HTMLLinkElement>("#letter-css")!.sheet!;
 for(const rule of Array.from(sheet.cssRules)){
  if(!(rule instanceof CSSStyleRule))continue;
  const nodes=Array.from(copy.querySelectorAll<HTMLElement>(rule.selectorText));
  if(copy.matches(rule.selectorText))nodes.push(copy);
  for(const node of nodes)node.style.cssText+=";"+rule.style.cssText;
 }
 for(const link of copy.querySelectorAll("a"))link.removeAttribute("href");
 return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div style="max-width:600px;margin:auto"><p style="font:14px Arial;color:#526882;padding:12px">Образец SocialNet. Действия отключены.</p>'+copy.outerHTML+"</div></body></html>";
}
function encode(text:string){
 return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}
function download(s:Example){
 const boundary="socialnet-sample-"+s.id;
 const part=(kind:string,text:string)=>["--"+boundary,"Content-Type: text/"+kind+"; charset=UTF-8",
  "Content-Transfer-Encoding: base64","",encode(text.replace(/\r?\n/g,"\r\n")).match(/.{1,76}/g)!.join("\r\n")];
 const title=Array.from("[Пример] "+s.subject);
 const subject:string[]=[];
 while(title.length)subject.push("=?UTF-8?B?"+encode(title.splice(0,18).join(""))+"?=");
 const file=["From: SocialNet <preview@socialnet.example>","To: demo@example.org","Date: "+new Date().toUTCString().replace("GMT","+0000"),
  "Subject: "+subject.join("\r\n "),"MIME-Version: 1.0",'Content-Type: multipart/alternative; boundary="'+boundary+'"',"",
  ...part("plain",plainContent(s)),...part("html",letterHTML()),"--"+boundary+"--",""].join("\r\n");
 const url=URL.createObjectURL(new Blob([file],{type:"message/rfc822"}));
 const link=document.createElement("a");link.href=url;link.download="SocialNet-"+s.id+".eml";link.click();
 setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function selected(){return samples.find(s=>location.hash==="#"+s.id)??samples[0]}
function Gallery(){
 const [s,set]=useState(selected()),[view,mode]=useState("html"),[hint,notify]=useState("");
 useEffect(()=>{
  function change(){set(selected());notify("")}
  window.addEventListener("hashchange",change);
  return ()=>window.removeEventListener("hashchange",change);
 },[]);
 return <div>
 <header><div class="bar"><a class="brand" href="/"><b>S</b>SocialNet</a><small>Почтовые уведомления</small></div></header>
 <main class="layout">
  <aside><h1>Примеры писем</h1><p class="hint">Восемь образцов с вымышленными данными. Письма никуда не отправляются.</p>
   <nav aria-label="Тип письма">{samples.map((ex,i)=><a href={"#"+ex.id} key={ex.id} aria-current={ex===s?"page":undefined}><span>0{i+1}</span>{ex.name}</a>)}</nav>
   <select aria-label="Тип письма" value={s.id} onChange={e=>{location.hash=e.currentTarget.value}}>{samples.map(ex=><option key={ex.id} value={ex.id}>{ex.name}</option>)}</select>
  </aside>
  <section class="stage"><div class="tools">
   <div class="size">{[["html","Письмо"],["mobile","Телефон"],["plain","Текст"]].map(([v,label])=><button key={v} class={v+"-toggle"} aria-pressed={view===v} onClick={()=>{mode(v);notify("")}}>{label}</button>)}</div>
   <button class="file" onClick={()=>{try{download(s);notify("")}catch{notify("Обновите страницу и повторите скачивание.")}}}>Скачать .eml</button>
  </div>
  <div class={"pane"+(view==="mobile"?" narrow":"")} aria-live="polite">
   <div class="kicker">Тема письма</div><h2 class="subject">{s.subject}</h2>
   {hint&&<div class="notice" role="status">{hint}</div>}
   <div class="preview" onClick={e=>{const a=(e.target as Element).closest("a");if(a){e.preventDefault();notify("«"+a.textContent+"» — пример действия. Переходы и изменение подписок отключены.");}}}>
    <div hidden={view==="plain"}><Letter s={s}/></div>
    {view==="plain"&&<pre class="plain">{plainContent(s)}</pre>}
   </div>
  </div></section>
 </main>
 </div>
}
render(<Gallery/>,document.getElementById("gallery")!);
