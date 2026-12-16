"use strict";
(() => {
 const $=id=>document.getElementById(id), media=$("player");
 let screen="", index=0, queue=[], applied=0, state="idle", action="", epoch=0;
 let follow=true, cues=[], plain=[], active=-2, lastContact=0, quiet, refresh, load=0;
 const ms=t=>Number.isFinite(t)?Math.min(86400000,Math.max(0,Math.round(t*1000))):0;
 const time=t=>Math.floor(t/60)+":"+String(Math.floor(t%60)).padStart(2,"0");
 const buttons=["accept","reset","exit","toggle","prev","next","seek","words","full"];
 function wake(){
  document.body.classList.remove("quiet");
  clearTimeout(quiet);
  if(!media.paused&&$("stage").classList.contains("movie"))quiet=setTimeout(()=>document.body.classList.add("quiet"),4200);
 }
 async function api(path,data){
  const controller=new AbortController(), deadline=setTimeout(()=>controller.abort(),9000);
  try{
   const r=await fetch("/api/v1/tv/"+path,{method:"POST",credentials:"omit",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:controller.signal});
   if(!r.ok)throw r.status;
   return await r.json();
  }finally{clearTimeout(deadline)}
 }
 function stop(){
  ++epoch;++load;clearTimeout(refresh);screen="";queue=[];state="idle";index=applied=0;action="";
  media.pause();media.removeAttribute("src");media.load();wake();
  $("pair").hidden=false;$("stage").hidden=true;
  $("qr").hidden=$("exit").hidden=$("accept").hidden=true;
  $("reset").hidden=false;$("digits").textContent=$("expires").textContent=$("notice").textContent="";
  $("heading").textContent="Подключение завершено";$("guide").textContent="Получите новый код для подключения телефона.";
  $("reset").focus();
 }
 async function start(){
  if(screen)api("pulse",{screen,action:"close"}).catch(()=>{});
  stop();
  const id=epoch;
  $("reset").hidden=true;$("heading").textContent="Смотрите на большом экране";$("guide").textContent="Получаем код…";
  try{
   const data=await api("open",{});
   if(id!==epoch)return;
   screen=data.screen;
   $("digits").textContent=data.code.slice(0,3)+" "+data.code.slice(3);
   $("expires").textContent="Код действует 5 минут";
   $("guide").textContent="Наведите камеру телефона на QR-код или откройте «На телевизор» в плеере SocialNet и введите код.";
   $("qr").src=data.qr;$("qr").hidden=false;lastContact=Date.now();
   poll(id);
  }catch(e){
   if(id!==epoch)return;
   $("guide").textContent=e===429?"Слишком много запросов. Повторите через минуту.":"Не удалось получить код. Проверьте подключение.";
   $("reset").hidden=false;$("reset").focus();
  }
 }
 function renderLyrics(){
  const t=ms(media.currentTime),duration=ms(media.duration);
  if(!cues.length&&plain.length&&duration>0){
   cues=plain.map((line,i)=>({line,ms:duration*i/plain.length}));
   $("timing").textContent="Приблизительно по длительности трека";
  }
  let i=-1;
  while(i+1<cues.length&&cues[i+1].ms<=t)i++;
  if(active===i)return;
  active=i;
  const box=$("lyrics");box.textContent="";
  for(let n=i-1;n<=i+1;n++){
   if(!cues[n]||!cues[n].line)continue;
   const el=document.createElement("div");el.textContent=cues[n].line;
   if(i===n)el.className="current";
   box.appendChild(el);
  }
 }
 function play(){
  const current=load;
  media.play().catch(err=>{
   if(current!==load||err.name==="AbortError")return;
   state=err.name==="NotAllowedError"?"blocked":"error";
   $("notice").textContent=state==="blocked"?"Для начала воспроизведения нажмите ОК на пульте.":"Не удалось воспроизвести файл";
   $("toggle").textContent="Воспроизвести";$("toggle").focus();wake();
  });
 }
 function select(pos,offset=0){
  if(!queue[pos])return;
  const current=++load, item=queue[index=pos],audio=item.url.startsWith("/audio/");
  state="loading";$("notice").textContent="";
  $("stage").classList.toggle("movie",!audio);
  $("pair").hidden=true;$("stage").hidden=false;
  $("title").textContent=item.title;$("artist").textContent=item.artist||"";
  $("number").textContent="Трек "+(index+1)+" из "+queue.length;
  $("cover").hidden=!item.cover;$("note").hidden=!!item.cover;
  if(item.cover)$("cover").src=item.cover;
  $("prev").disabled=index===0;$("next").disabled=index+1===queue.length;
  cues=[];plain=[];active=-2;$("lyrics").textContent=$("timing").textContent="";
  if(audio){
   $("timing").textContent="Загружаем текст…";
   api("lyrics",{screen,url:item.url}).then(song=>{
    if(load!==current)return;
    cues=song.cues||[];plain=(song.text||"").split("\n").map(s=>s.trim()).filter(Boolean);
    $("timing").textContent=cues.length||plain.length?"":"Текст песни пока недоступен";
    active=-2;renderLyrics();
   }).catch(()=>{if(load===current)$("timing").textContent="Текст песни пока недоступен"});
  }
  media.onloadedmetadata=()=>{
   if(load!==current)return;
   if(offset>0&&offset<ms(media.duration))media.currentTime=offset/1000;
   renderLyrics();
  };
  media.src=item.url;play();wake();$("toggle").focus();
 }
 function apply(out){
  if(out.revision<=applied)return;
  switch(out.action){
   case "load":queue=out.items;select(out.index,out.position);break;
   case "seek":if(media.readyState)media.currentTime=out.position/1000;break;
   case "play":play();break;
   case "pause":media.pause();break;
   case "previous":select(index-1);break;
   case "next":select(index+1);break;
  }
  applied=out.revision;
 }
 async function poll(id){
  const sent=action;
  try{
   const out=await api("pulse",{screen,action:sent,applied,index,state,position:ms(media.currentTime),duration:ms(media.duration)});
   if(id!==epoch)return;
   lastContact=Date.now();
   if($("notice").textContent.startsWith("Восстанавливаем"))$("notice").textContent="";
   if(out.confirmed){
    action="";
    if(!queue.length){
     $("heading").textContent="Телефон подключён";
     $("guide").textContent="Выберите музыку или видео на телефоне и нажмите «Передать на ТВ».";
     $("accept").hidden=$("reset").hidden=true;$("digits").textContent="";
     $("exit").hidden=false;
    }
    apply(out);
   }else if(out.challenge&&$("accept").hidden){
    $("heading").textContent="Сверьте цифры";
    $("guide").textContent="Подключите телефон, только если на нём показаны те же цифры.";
    $("digits").textContent=out.challenge;$("expires").textContent="";
    $("qr").hidden=true;$("accept").hidden=$("reset").hidden=false;$("accept").focus();
   }
  }catch(e){
   if(id!==epoch)return;
   if(e===404||Date.now()-lastContact>35000){stop();return}
   $("notice").textContent="Восстанавливаем соединение…";
  }
  refresh=setTimeout(()=>poll(id),action?400:screen&&queue.length?950:1350);
 }
 media.onplaying=()=>{state="playing";$("notice").textContent="";$("toggle").textContent="Пауза";wake()};
 media.onpause=()=>{if(media.paused&&queue.length&&state!=="error"){state="paused";$("toggle").textContent="Продолжить";wake()}};
 media.onended=()=>{state="ended";if(index+1<queue.length)select(index+1)};
 media.onerror=()=>{if(queue.length){state="error";$("notice").textContent="Файл недоступен или формат не поддерживается";wake()}};
 media.ontimeupdate=()=>{
  $("time").textContent=time(media.currentTime)+" / "+time(ms(media.duration)/1000);
  $("seek").max=String(ms(media.duration)/1000);$("seek").value=String(media.currentTime);
  renderLyrics();
 };
 $("cover").onerror=()=>{$("cover").hidden=true;$("note").hidden=false};
 $("words").onclick=()=>{follow=!follow;$("lyrics").hidden=$("timing").hidden=!follow;$("words").setAttribute("aria-pressed",String(follow))};
 $("seek").oninput=()=>{if(media.readyState)media.currentTime=Number($("seek").value)};
 $("toggle").onclick=()=>media.paused?play():media.pause();
 $("prev").onclick=()=>select(index-1);$("next").onclick=()=>select(index+1);
 $("full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{$("notice").textContent="Используйте полноэкранный режим браузера"}};
 $("accept").onclick=()=>{action="accept";$("guide").textContent="Подключаем…"};
 $("reset").onclick=start;
 $("exit").onclick=()=>{api("pulse",{screen,action:"close"}).catch(()=>{});stop()};
 window.addEventListener("pagehide",()=>{if(screen)navigator.sendBeacon("/api/v1/tv/pulse",new Blob([JSON.stringify({screen,action:"close"})],{type:"application/json"}))});
 document.addEventListener("mousemove",wake);
 document.addEventListener("keydown",e=>{
  wake();
  if(e.key==="MediaPlayPause"||e.key===" "&&e.target===document.body){e.preventDefault();$("toggle").click()}
  if(!["ArrowLeft","ArrowRight","ArrowDown","ArrowUp"].includes(e.key))return;
  if(e.target===$("seek")&&["ArrowLeft","ArrowRight"].includes(e.key))return;
  const available=buttons.map($).filter(x=>x.offsetWidth&&!x.disabled);
  if(!available.length)return;
  e.preventDefault();
  const offset=["ArrowLeft","ArrowUp"].includes(e.key)?-1:1;
  available[(available.indexOf(document.activeElement)+offset+available.length)%available.length].focus();
 });
 start();
})();
