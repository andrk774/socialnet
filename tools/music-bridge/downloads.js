const list=document.getElementById('list'),status=document.getElementById('status');
let rows=[],busy=false,controller,automatic=false,autoTimer,closed=false;
const blobs=new Map(),attempted=new Set(),reports=new Map();
const query=new URLSearchParams(location.search),onlyKey=/^-?\d+_\d+$/.test(query.get('key')||'')?query.get('key'):null;
const safeName=value=>value.replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').replace(/[. ]+$/g,'').slice(0,100)||'track';
const resultKey=row=>`downloadResult:${row.kind}:${row.key||row.base}`;
const attemptKey=row=>`${resultKey(row)}:${row.url}`; // memory only, not receipts
async function report(row,state,message){
 const value={key:row.key||null,state,message,time:Date.now()};reports.set(resultKey(row),value);
 if(row.note)row.note.textContent=message;
 if(row.key)await chrome.storage.session.set({[resultKey(row)]:value});
}
async function refresh(){
 if(busy)return;
 const {catalogue=[],audioWatch}=await chrome.storage.session.get(['catalogue','audioWatch']);
 rows=[];list.replaceChildren();const known=new Set();
 for(const t of catalogue){
  if(onlyKey&&t.key!==onlyKey)continue;
  const title=`${t.artist} — ${t.title}`,base=`${safeName(title)}_${safeName(t.key)}`;
  const url=SocialnetVK.audioURL(t.url),stream=SocialnetVK.streamURL(t.stream);
  if(url||stream){known.add(url||stream);rows.push({url:url||stream,stream:!url&&stream,expectedDuration:t.duration,title:`Трек: ${title}`,base,key:t.key,kind:'audio',known:true});}
  if(SocialnetVK.coverURL(t.cover))rows.push({url:t.cover,title:`Обложка: ${title}`,base:base+'_cover',key:t.key,kind:'cover',known:true});
 }
 if(!onlyKey&&audioWatch?.until>Date.now())for(const t of audioWatch.items||[])if(t.direct&&SocialnetVK.audioURL(t.url)&&!known.has(t.url)){known.add(t.url);rows.push({url:t.url,title:`Без привязки к песне · ${new URL(t.url).hostname}`,base:`unidentified_${rows.length+1}`,kind:'audio',known:false});}
 for(const row of rows){
  const label=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=row.known;row.box=box;label.append(box,document.createTextNode(' '+row.title));
  const note=document.createElement('small');row.note=note;
  note.textContent=reports.get(resultKey(row))?.message||(row.stream?'HLS / DASH: автоматическая сборка':!row.known?'Нет подтверждённой связи с песней: автоматическое скачивание отключено.':'');
  if(row.key){const state=await previous(row);if(state==='unknown')note.textContent='История есть, но наличие файла не подтверждено. Можно скачать заново.';else if(state==='complete')note.textContent='Файл найден в загрузках браузера.';}
  label.append(note);list.append(label);
 }
 status.textContent=`Треки: ${rows.filter(r=>r.kind==='audio'&&r.known).length}, из них потоки: ${rows.filter(r=>r.stream).length}. Обложки: ${rows.filter(r=>r.kind==='cover').length}. ${automatic?'Автоскачивание включено.':''}`;
}
async function previous(row){
 if(!row.key)return null;
 return AudioDownloadHistory.check(row.key,row.kind);
}
async function waitDownload(id,signal){
 try{while(true){if(signal.aborted)throw Error('Остановлено пользователем.');const [file]=await chrome.downloads.search({id});
  if(!file||file.state==='interrupted')throw Error('Браузер прервал сохранение.');if(file.state==='complete')return;
  await new Promise(resolve=>setTimeout(resolve,300));
 }}catch(e){await chrome.downloads.cancel(id).catch(()=>{});throw e;}
}
async function fileBytes(row,signal){
 if(row.stream){const result=await StreamBuilder.build(row.stream,{signal,expectedDuration:row.expectedDuration,onProgress:p=>{
   const text=p.stage==='manifest'?'Чтение манифеста…':p.stage==='retry'?`Повтор сегмента ${p.attempt}/2`:p.stage==='segment'?`Сегмент ${p.part} / ${p.total} · ${((p.bytes||0)/1048576).toFixed(1)} МБ`:'Поток собран';
   status.textContent=`${row.title}: ${text}`;if(row.note)row.note.textContent=text;
  }});return {blob:new Blob([result.data],{type:result.mime}),ext:result.ext};}
 const response=await fetch(row.url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal});
 if(!response.ok)throw Error(`HTTP ${response.status}. Обновите ссылку в исходном сервисе.`);
 let mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
 const types={'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/webp':'webp'};
 if(row.kind==='cover'&&!types[mime])throw Error('Неподдерживаемый формат обложки.');
 if(row.kind==='audio'&&!/^(audio\/|application\/(octet-stream|ogg)$)/.test(mime))throw Error('Ответ не является аудиофайлом.');
 const limit=(row.kind==='cover'?5:50)*1024*1024,declared=Number(response.headers.get('content-length'));
 if(declared>limit){await response.body?.cancel();throw Error('Файл слишком большой.');}
 if(!response.body)throw Error('Пустой ответ.');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){if(signal.aborted)throw Error('Остановлено.');const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('Файл слишком большой.');chunks.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 if(!size||(!response.headers.get('content-encoding')&&declared>0&&declared!==size))throw Error('Файл получен не полностью.');
 let ext=types[mime];
 if(row.kind==='audio'){const data=new Uint8Array(size);let at=0;for(const part of chunks){data.set(part,at);at+=part.length;}const format=SocialnetVK.audioFormat(data,true);mime=format.mime;ext=format.ext;}
 return {blob:new Blob(chunks,{type:mime}),ext};
}
async function saveRows(selection,force=false){
 if(busy||!selection.length)return;
 return navigator.locks.request('socialnet-download-queue',{ifAvailable:true},async lock=>{
  if(!lock){status.textContent='Очередь скачивания уже работает в другой вкладке.';return;}
  busy=true;controller=new AbortController();document.getElementById('save').disabled=true;let done=0,failed=0,skipped=0;
  try{for(const row of selection){
   if(controller.signal.aborted||closed)break;
   attempted.add(attemptKey(row));const timer=setTimeout(()=>controller.abort(),180000);let blobURL;
   try{
    const state=await previous(row);if(state==='downloading'||(state&&!force)){row.box.checked=false;skipped++;await report(row,state,state==='complete'?'Файл найден — повтор пропущен':state==='unknown'?'Наличие файла не подтверждено: используйте «Скачать выбранные заново».':'Уже скачивается в браузере');continue;}
    await report(row,'loading','Загрузка и проверка…');status.textContent=`Получаю: ${row.title}`;
    const {blob,ext}=await fileBytes(row,controller.signal);if(controller.signal.aborted)throw Error('Остановлено.');
    blobURL=URL.createObjectURL(blob);
    const options={url:blobURL,filename:`socialnet-music/${row.base}.${ext}`,conflictAction:'uniquify',saveAs:false};
    const result=row.key?await AudioDownloadHistory.start(row.key,options,{force,kind:row.kind}):{id:await chrome.downloads.download(options)};
    if(result.skipped){skipped++;row.box.checked=false;await report(row,result.state,'Повтор пропущен: скачивание уже есть.');continue;}
    const id=result.id;blobs.set(id,blobURL);
    if(row.kind==='cover'&&row.key)await chrome.storage.local.set({[`downloadedCover:${row.key}`]:{id}});
    await report(row,'downloading','Браузер сохраняет файл…');await waitDownload(id,controller.signal);
    blobs.delete(id);done++;row.box.checked=false;await report(row,'complete',`Скачано · ${(blob.size/1048576).toFixed(1)} МБ · ${ext.toUpperCase()}`);
   }catch(e){failed++;await report(row,controller.signal.aborted?'cancelled':'error',e.message||'Не удалось скачать файл.');}
   finally{clearTimeout(timer);if(blobURL){for(const [id,url] of blobs)if(url===blobURL)blobs.delete(id);URL.revokeObjectURL(blobURL);}}
  }}finally{busy=false;document.getElementById('save').disabled=false;status.textContent=`Скачано: ${done}. Пропущено: ${skipped}. Ошибок: ${failed}. ${controller.signal.aborted?'Остановлено.':automatic?'Ожидаю новые треки…':''}`;}
 });
}
async function tick(){
 if(!automatic||closed)return;
 try{if(!busy){await refresh();await saveRows(rows.filter(r=>r.known&&!attempted.has(attemptKey(r))));}}
 catch(e){status.textContent=e.message;}
 if(automatic&&!closed)autoTimer=setTimeout(tick,4000);
}
function stop(){automatic=false;clearTimeout(autoTimer);controller?.abort();document.getElementById('auto').disabled=false;void chrome.storage.session.set({downloadQueueStopped:true});status.textContent='Очередь остановлена. Завершённые файлы сохранены.';}
document.getElementById('refresh').onclick=()=>refresh().catch(e=>status.textContent=e.message);
document.getElementById('select').onclick=()=>{if(!busy)rows.forEach(r=>r.box.checked=r.known);};
document.getElementById('stop').onclick=stop;
document.getElementById('save').onclick=()=>saveRows(rows.filter(r=>r.box.checked));
document.getElementById('redownload').onclick=()=>{if(busy)return;if(confirm('Скачать выбранные файлы заново? Существующие копии сохранятся под другими именами.'))return saveRows(rows.filter(r=>r.box.checked),true);};
document.getElementById('auto').onclick=async()=>{if(automatic)return;automatic=true;attempted.clear();document.getElementById('auto').disabled=true;await chrome.storage.session.set({downloadQueueStopped:false});await tick();};
document.getElementById('retry').onclick=()=>{if(busy)return;const failed=rows.filter(r=>['error','cancelled'].includes(reports.get(resultKey(r))?.state));return saveRows(failed);};
chrome.storage.onChanged.addListener((changes,area)=>{if(area!=='session')return;if(changes.cancelStreamDownloads?.newValue)stop();if(changes.resumeStreamDownloads?.newValue&&!onlyKey)void document.getElementById('auto').onclick();});
window.addEventListener('pagehide',()=>{closed=true;stop();for(const id of blobs.keys())void chrome.downloads.cancel(id).catch(()=>{});for(const url of blobs.values())URL.revokeObjectURL(url);blobs.clear();});
refresh().then(()=>{if(query.get('auto')==='1')void document.getElementById('auto').onclick();}).catch(e=>status.textContent=e.message);
