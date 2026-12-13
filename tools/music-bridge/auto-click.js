void (async() => {
 if(!SocialnetVK.vkPage(location.href)||globalThis.__snClicker)return;
 let stopped=false,reloading=false,timer;
 const send=async m=>{const r=await chrome.runtime.sendMessage(m);if(r?.error)throw Error(r.error);return r||{};};
 const panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:20px;left:20px;z-index:2147483647;padding:16px;background:white;color:#222;border:2px solid #2787f5;border-radius:12px;font:15px sans-serif';
 const label=document.createElement('p'),stop=document.createElement('button'),results=document.createElement('div');
 results.style.cssText='max-height:180px;overflow:auto';stop.textContent='Стоп';panel.append(label,stop,results);document.body.append(panel);
 const halt=message=>{stopped=true;clearTimeout(timer);globalThis.__snClicker=null;label.textContent=message;stop.textContent='Закрыть';stop.onclick=()=>panel.remove();void send({op:'queueStop'}).catch(()=>{});void send({op:'trackCancel'}).catch(()=>{});};
 const pageFailed=()=>{
  const text=(document.body?.innerText||'').replace(panel.innerText||'\u0000','');
  if(/При загрузке аудиозаписи произошла ошибка|Что-то пошло не так/.test(text)||/Ошибка\s+50[0234]/i.test(document.title||'')){
   halt('источника не загрузил музыку. Очередь остановлена. Обновите страницу; когда список и воспроизведение заработают, запустите сбор заново. Уже скачанные файлы сохранены.');return true;
  }return false;
 };
 globalThis.__snClicker={stop:()=>halt('Остановлено.')};stop.onclick=globalThis.__snClicker.stop;
 window.addEventListener('pagehide',()=>{if(!reloading)halt('Страница закрыта.');},{once:true});
 const selector='.audio_row__play_btn,button[aria-label="Воспроизвести"],button[title="Воспроизвести"],button[aria-label="Play"],button[aria-label="Начать прослушивание"],[role="button"][aria-label="Начать прослушивание"]';
 const scan=()=>{
  const map=new Map();for(const row of document.querySelectorAll('[data-audio],[data-audio-id][data-testentitytag="audio"]')){
   let key=row.getAttribute('data-audio-id');try{const a=JSON.parse(row.getAttribute('data-audio'));if(Array.isArray(a))key=`${a[1]}_${a[0]}`;}catch{}
   const button=row.querySelector(selector);if(/^-?\d+_\d+$/.test(key)&&button&&!map.has(key))map.set(key,button);
  }return map;
 };
 let q;
 const save=()=>send({op:'queueSave',queue:q});
 const render=text=>{const p=document.createElement('p');p.textContent=text;results.append(p);};
 const advance=async text=>{q.results.push(text);render(text);q.index++;await save();if(!stopped)await next();};
 async function next(){
  if(stopped)return;
  if(q.index>=q.keys.length){halt('Очередь завершена. Файлы — в Загрузки/socialnet-music.');return;}
  const key=q.keys[q.index];let b,waitStart=Date.now();
  async function locate(){
   if(stopped)return;
   if(pageFailed())return;
   b=scan().get(key);
   if(!b){
    if(Date.now()-waitStart>=30000){await advance(`${key}: запись не найдена после загрузки страницы.`);return;}
    label.textContent='Ожидаем строку нужного трека. При необходимости прокрутите список.';timer=setTimeout(locate,1000);return;
   }
   if(!b.isConnected||b.disabled||b.closest('[aria-disabled="true"]')){await advance(`${key}: кнопка недоступна.`);return;}
   const prepared=await send({op:'trackPrepare',key});if(stopped)return;
   if(prepared.skip){await advance(`${key}: пропущен — ${prepared.reason}.`);return;}
   b.click();const started=Date.now();let downloadingAt=0,lastReason='';
   async function poll(){
    if(stopped)return;
    if(pageFailed())return;
    try{
     if(!downloadingAt&&Date.now()-started>=60000){
      if(!q.retried.includes(key)){
       await save();if(stopped)return;reloading=true;
       const r=await send({op:'queueReload',key});
       if(r.retry){label.textContent='Одна повторная попытка после перезагрузки…';return;}reloading=false;
      }
      await advance(`${key}: ошибка — ссылка не подтверждена за 60 секунд. ${lastReason}`);return;
     }
     label.textContent=`Трек ${q.index+1} / ${q.keys.length}. ${downloadingAt?'Скачивание аудио и обложки…':'Ожидание проверенной ссылки (до 60 секунд)…'}`;
     const r=await send({op:'trackPoll',key});if(stopped)return;
     if(r.reason){lastReason=r.reason;label.textContent+=` ${lastReason}`;}
     if(r.state==='complete'){await advance(`${key}: скачано. ${r.warning||''}`);return;}
     if(r.state==='downloading')downloadingAt ||= Date.now();
     if(downloadingAt&&Date.now()-downloadingAt>180000){await send({op:'trackCancel'});await advance(`${key}: скачивание превысило 3 минуты.`);return;}
     timer=setTimeout(poll,1000);
    }catch(e){if(!stopped)halt(e.message);}
   }timer=setTimeout(poll,1000);
  }await locate();
 }
 try{
  q=(await send({op:'queueGet'})).queue;
  if(stopped)return;
  if(!q)q={keys:[...scan().keys()].slice(0,5000),index:0,retried:[],results:[]};
  if(!q.keys.length){halt('Кнопки воспроизведения не распознаны.');return;}
  q.results.forEach(render);await save();await next();
 }catch(e){halt(e.message);}
})();
