void(async()=>{
 if(!SocialnetVK.vkPage(location.href)||globalThis.__snLibraryScan)return;
 let stopped=false,round=0,idle=0,previous=0;const keys=new Set(),startURL=location.href;
 const panel=document.createElement('aside');panel.style.cssText='position:fixed;bottom:16px;left:16px;right:16px;max-width:620px;z-index:2147483647;padding:18px;border:1px solid #bfd5f3;border-radius:18px;background:#fff;color:#172436;font:15px/1.5 system-ui;box-shadow:0 8px 40px #0003';
 const title=document.createElement('strong'),status=document.createElement('p'),stop=document.createElement('button');title.textContent='Перенос музыки в SocialNet · Сбор списка';stop.textContent='Остановить';stop.style.cssText='padding:10px 18px;border:0;border-radius:10px;background:#2787f5;color:white;font:inherit';panel.append(title,status,stop);document.body.append(panel);
 const finish=message=>{stopped=true;globalThis.__snLibraryScan=null;status.textContent=message;stop.textContent='Закрыть';stop.onclick=()=>panel.remove();};
 globalThis.__snLibraryScan={stop:()=>finish(`Сбор остановлен. Найдено уникальных записей: ${keys.size}. Уже собранный список сохранён для этой сессии.`)};
 stop.onclick=()=>globalThis.__snLibraryScan?.stop();
 try{
  while(!stopped&&round++<200){
   if(location.href!==startURL)throw Error('Страница изменилась. Откройте нужный список и начните сбор заново.');
   const text=(document.body.innerText||'').replace(panel.innerText||'\u0000','');
   if(/Что-то пошло не так|При загрузке аудиозаписи произошла ошибка/.test(text)||/Ошибка\s+50[0234]/i.test(document.title))throw Error('источника не загрузил музыку. Сбор остановлен; повторите после восстановления страницы.');
   const scan=SocialnetVK.collect();scan.items.forEach(t=>keys.add(t.key));
   const r=await chrome.runtime.sendMessage({op:'collectBatch',items:scan.items});if(r.error)throw Error(r.error);if(stopped)break;
   status.textContent=`Найдено в этом проходе: ${keys.size}. Всего в списке: ${r.count}; с аудиофайлом: ${r.available}. Прокручиваем страницу…`;
   let scroller=document.scrollingElement;const row=document.querySelector('[data-audio],[data-audio-id][data-testentitytag="audio"]');
   for(let el=row?.parentElement;el&&el!==document.body;el=el.parentElement){if(/auto|scroll/.test(getComputedStyle(el).overflowY)&&el.scrollHeight>el.clientHeight+10){scroller=el;break;}}
   const atEnd=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-8;
   idle=keys.size===previous&&atEnd?idle+1:0;previous=keys.size;
   if(idle>=10||keys.size>=5000)break;
   scroller.scrollBy({top:Math.max(250,scroller.clientHeight*.75),behavior:'instant'});
   await new Promise(resolve=>setTimeout(resolve,800));
  }
  if(!stopped)finish(`Собрано уникальных записей: ${keys.size}. ${keys.size>=5000?'Достигнут лимит 5000 записей.':'Новые строки больше не появились или достигнут лимит времени.'} Сравните число с количеством песен в исходном сервисе: полнота медиатеки автоматически не подтверждена. Теперь откройте перенос в SocialNet.`);
 }catch(e){if(!stopped)finish(e.message);}
})();
