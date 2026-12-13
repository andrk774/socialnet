// Only player-bound URLs are eligible. Network timing is not track identity.
async function queueStreamDownload(track,snapshot,slot){
  const {catalogue=[]}=await chrome.storage.session.get('catalogue');
  const item={...track,...core.coverFields([core.coverCandidate(track),snapshot.title===track.title&&snapshot.artist===track.artist?core.coverCandidate(snapshot):null])};
  await chrome.storage.session.set({catalogue:await excludeRejected(core.merge(catalogue,[item])),[slot]:{key:track.key,stream:true,started:Date.now()}});
  const {streamDownloadTab}=await chrome.storage.session.get('streamDownloadTab');
  const url=chrome.runtime.getURL('downloads.html?auto=1');let tab;
  if(streamDownloadTab)try{tab=await chrome.tabs.get(streamDownloadTab);}catch{}
  await chrome.storage.session.set({resumeStreamDownloads:Date.now(),downloadQueueStopped:false});
  if(tab?.url!==url)tab=await chrome.tabs.create({url,active:false});
  await chrome.storage.session.set({streamDownloadTab:tab.id});
  return {state:'downloading',warning:'Поток передан в автоматическую сборку и скачивание.'};
}
async function trackDownload(m,sender){
  if(sender.id!==chrome.runtime.id||sender.frameId!==0||!core.vkPage(sender.url)||!sender.tab?.id)throw Error('Недопустимая вкладка.');
  const slot=`trackDownload:${sender.tab.id}`;
  const old=(await chrome.storage.session.get(slot))[slot];
  if(m.op==='trackCancel'){
    if(old?.stream)await chrome.storage.session.set({cancelStreamDownloads:Date.now()});
    for(const id of old?.ids||[])await chrome.downloads.cancel(id).catch(()=>{});
    await chrome.storage.session.remove(slot);return {};
  }
  const {autoSource}=await chrome.storage.session.get('autoSource');
  if(autoSource?.tabId!==sender.tab.id||autoSource.until<=Date.now())throw Error('Автосбор отключён.');
  if(!/^-?\d+_\d+$/.test(m.key))throw Error('Некорректный трек.');
  if(old?.key===m.key){
    if(old.stream){
      const state=await AudioDownloadHistory.check(m.key);if(state==='complete')return {state};
      if(state==='unknown')return {error:'Наличие файла не подтверждено. Откройте очередь и нажмите «Скачать выбранные заново».'};
      const resultSlot=`downloadResult:audio:${m.key}`,values=await chrome.storage.session.get([resultSlot,'downloadQueueStopped','streamDownloadTab']);
      if(values.downloadQueueStopped)return {error:'Автоскачивание остановлено. Включите его на странице очереди.'};
      const result=values[resultSlot];if(result?.time>=old.started&&['error','cancelled'].includes(result.state))return {error:result.message};
      if(!state&&result?.time>=old.started&&result.state==='complete')return {error:'Скачанный файл удалён. Откройте очередь и нажмите «Скачать выбранные заново».'};
      try{const tab=await chrome.tabs.get(values.streamDownloadTab);if(!tab.url?.startsWith(chrome.runtime.getURL('downloads.html')))throw Error();}
      catch{return {error:'Вкладка автоматического скачивания закрыта.'};}
      return {state:'downloading'};
    }
    const files=await Promise.all(old.ids.map(id=>chrome.downloads.search({id})));
    if(files.some(a=>!a[0]||a[0].state==='interrupted'))return {error:'Скачивание прервано. Проверьте загрузки браузера.'};
    if(files.some(a=>a[0].state==='complete'&&a[0].exists!==true))return {error:'Скачанный файл удалён или его наличие не подтверждено. Откройте очередь и нажмите «Скачать выбранные заново».'};
    return {state:files.every(a=>a[0].state==='complete')?'complete':'downloading',warning:old.warning};
  }
  const downloaded=await AudioDownloadHistory.check(m.key);
  if(downloaded==='unknown')return {error:'История скачивания есть, но наличие файла неизвестно. Откройте очередь и нажмите «Скачать выбранные заново».'};
  if(downloaded)return {state:downloaded,warning:downloaded==='complete'?'Повтор пропущен: файл найден.':'Этот трек уже скачивается. Ожидаем завершения.'};
  const snapshot=async()=>{
    const [r]=await chrome.scripting.executeScript({target:{tabId:sender.tab.id},world:'MAIN',files:['playing.js']});
    return r?.result;
  };
  const p=await snapshot(),t=core.track(p?.raw);
  if(p?.online===false)return {state:'waiting',reason:'Нет сети: браузер сообщает об отсутствии подключения.'};
  if(!t)return {state:'waiting',reason:'Плеер не предоставил идентификатор текущей записи.'};
  if(t.key!==m.key)return {state:'waiting',reason:'В плеере другая запись: нажатие не переключило ожидаемый трек.'};
  const url=core.audioURL(t.url)||core.audioURL(p.url);
  const stream=t.stream||(p.source==='response-id'?core.streamURL(p.url):null);
  if(!url&&stream){
    const {rejectedAudio={}}=await chrome.storage.session.get('rejectedAudio');if((rejectedAudio[t.key]||[]).includes(stream))return {state:'waiting',reason:'Этот источник исключён для трека.'};
    const again=await snapshot(),current=core.track(again?.raw),currentStream=current?.stream||(again?.source==='response-id'?core.streamURL(again.url):null);
    if(current?.key!==t.key||currentStream!==stream)return {state:'waiting',reason:'Источник потока сменился во время проверки.'};
    return queueStreamDownload({...t,stream,url:null},p,slot);
  }
  if(!url){
    if(p.reason)return {state:'waiting',reason:p.reason};
    if(/\.(m3u8|mpd)(?:\?|$)/i.test(p.url||''))return {state:'waiting',reason:'Найден манифест текущей записи; требуется сборка потока.'};
    const {audioWatch:watch}=await chrome.storage.session.get('audioWatch');
    const items=watch?.tabId===sender.tab.id&&watch.until>Date.now()?watch.items||[]:[];
    const attempt=(await chrome.storage.session.get(`trackAttempt:${sender.tab.id}`))[`trackAttempt:${sender.tab.id}`];
    const recent=items.filter(x=>!attempt||x.time>=attempt.time);
    if(recent.some(x=>!x.direct))return {state:'waiting',reason:'Обнаружен поток или манифест; прямая ссылка текущего трека не подтверждена.'};
    const count=recent.filter(x=>x.direct&&core.audioURL(x.url)).length;
    return {state:'waiting',reason:count
      ?`В сетевом журнале есть аудиофайлы (${count}), но их связь с текущей песней не подтверждена.`
      :'Нет новых аудиозапросов после запуска трека; возможны кэш или недоступный источник.'};
  }
  const {rejectedAudio={},catalogue=[]}=await chrome.storage.session.get(['rejectedAudio','catalogue']);
  if((rejectedAudio[t.key]||[]).includes(url))return {state:'waiting'};
  let r;try{r=await fetch(url,{method:'HEAD',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});}
  catch{return {state:'waiting',reason:'Сетевая проверка файла не завершилась: тайм-аут, ошибка соединения или перенаправление.'};}
  const mime=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  const types={'audio/mpeg':'mp3','audio/mp3':'mp3','audio/aac':'aac','audio/aacp':'aac','audio/mp4':'m4a','audio/ogg':'ogg','audio/flac':'flac','audio/wav':'wav','application/octet-stream':'bin'};
  if(!r.ok||!types[mime])return {state:'waiting',reason:`Проверка файла: HTTP ${r.status}; тип ${types[mime]?'аудио':'неподдерживаемый или отсутствует'}.`};
  if(Number(r.headers.get('content-length'))>core.MAX_BYTES)throw Error('Аудиофайл больше 50 МБ.');
  let detected;
  try{detected=await core.probeAudio(url,fetch);}
  catch(e){return {state:'waiting',reason:e.message||'Не удалось подтвердить формат аудио.'};}
  if(p.expectedDuration>0){
    const [probe]=await chrome.scripting.executeScript({target:{tabId:sender.tab.id},world:'MAIN',args:[url],func:source=>new Promise(resolve=>{
      const audio=new Audio();let done=false;
      const finish=value=>{if(done)return;done=true;clearTimeout(timer);audio.onloadedmetadata=null;audio.onerror=null;audio.removeAttribute('src');audio.load();resolve(value);};
      const timer=setTimeout(()=>finish(null),8000);
      audio.preload='metadata';audio.onloadedmetadata=()=>finish(Number.isFinite(audio.duration)?audio.duration:null);audio.onerror=()=>finish(null);audio.src=source;
    })});
    if(!(probe?.result>0))return {state:'waiting',reason:'Не удалось проверить длительность найденного файла.'};
    if(Math.abs(probe.result-p.expectedDuration)>Math.max(3,p.expectedDuration*0.02))return {state:'waiting',reason:'Длительность найденного файла не совпадает с треком.'};
  }
  const again=await snapshot(),current=core.track(again?.raw);
  if(current?.key!==t.key||(core.audioURL(current.url)||core.audioURL(again.url))!==url)return {state:'waiting',reason:'Во время проверки изменился ID трека или его источник.'};
  const base=`socialnet-music/${`${t.artist} — ${t.title}`.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100)}_${t.key}`;
  const ids=[];let warning='';
  try{
    const started=await AudioDownloadHistory.start(t.key,{url,filename:`${base}.${detected.ext}`,saveAs:false,conflictAction:'uniquify'});
    if(started.skipped)return {state:started.state,warning:started.state==='complete'?'Повтор пропущен: трек уже скачан.':'Этот трек уже скачивается. Ожидаем завершения.'};
    ids.push(started.id);
    await chrome.storage.session.set({[slot]:{key:t.key,ids,warning}});
    const cover=core.bestCover([
      ...(p.title===t.title&&p.artist===t.artist?[core.coverCandidate(p)]:[]),
      core.coverCandidate(catalogue.find(x=>x.key===t.key))
    ]);
    if(cover){
      try{
        const c=await fetch(cover,{method:'HEAD',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
        const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif'}[(c.headers.get('content-type')||'').split(';')[0]];
        if(!c.ok||!ext||Number(c.headers.get('content-length'))>5*1024*1024)throw Error('Обложка недоступна');
        ids.push(await chrome.downloads.download({url:cover,filename:`${base}_cover.${ext}`,saveAs:false,conflictAction:'uniquify'}));
      }catch{warning='Трек скачивается, обложку скачать не удалось.';}
    }else warning='Трек скачивается, обложка не найдена.';
    await chrome.storage.session.set({[slot]:{key:t.key,ids,warning}});
    return {state:'downloading',warning};
  }catch(e){for(const id of ids)await chrome.downloads.cancel(id).catch(()=>{});throw e;}
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!['trackPoll','trackCancel'].includes(m.op))return;
  const task=writes.then(()=>trackDownload(m,sender));writes=task.catch(()=>{});
  task.then(reply,e=>reply({error:e.message}));return true;
});
