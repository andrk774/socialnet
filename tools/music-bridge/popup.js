const status=document.getElementById("status");
document.getElementById('lookupId').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('lookup.html')});
document.getElementById('autoClick').onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!SocialnetVK.vkPage(tab?.url))throw Error('Откройте список музыки источника.');
  if(!confirm('Скачать загруженные записи (до 5000) по очереди с обложками? Следующий трек включится после завершения скачивания. Поиск ссылки — до 60 секунд. Очередь сохраняется; остановка — кнопкой «Стоп» на странице источника.'))return 'Отменено.';
  const r=await chrome.runtime.sendMessage({op:'autoStart',tabId:tab.id,label:document.getElementById('playlist').value});if(r.error)throw Error(r.error);
  await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['find-audio.js']});
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','auto-click.js']});
  return 'Команда отправлена. Состояние и «Стоп» — на странице источника. Ссылки требуют проверки песни.';
});
document.getElementById('assembleStream').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('assembler.html')});
let audioCandidates=[],audioTab=null,audioTrack=null;
const preview=document.getElementById('audioPreview'),verified=document.getElementById('verifiedAudio');
function resetPreview(){preview.pause();preview.removeAttribute('src');preview.load();preview.hidden=true;verified.checked=false;verified.disabled=true;}
preview.onplaying=()=>{verified.disabled=false;};
preview.onerror=()=>{verified.checked=false;verified.disabled=true;status.textContent='Не удалось прослушать файл. Связь с песней не подтверждена.';};
document.getElementById('rejectAudio').onclick=()=>action(async()=>{
  const select=document.getElementById('audioChoice'),index=Number(select.value),chosen=audioCandidates[index];
  if(!chosen||!audioTrack)throw Error('Сначала выберите файл.');
  const result=await chrome.runtime.sendMessage({op:'rejectAudio',key:audioTrack.key,url:chosen.url});
  if(result.error)throw Error(result.error);
  resetPreview();select.querySelector(`option[value="${index}"]`)?.remove();select.value='-1';audioCandidates[index]=null;
  document.getElementById('hideAudio').onclick();
  return 'Этот файл исключён для данной песни. Выберите другой кандидат; если его нет, включите нужную песню в исходном сервисе и повторите поиск.';
});
document.getElementById('previewAudio').onclick=()=>action(async()=>{
  const r=audioCandidates[Number(document.getElementById('audioChoice').value)];
  if(!r)throw Error('Выберите файл.');
  resetPreview();preview.src=r.url;preview.hidden=false;await preview.play();
  return 'Сравните звук с указанной песней. Если совпадает, отметьте подтверждение.';
});
document.getElementById('findAudio').onclick=()=>action(findAudio);
async function findAudio(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!SocialnetVK.vkPage(tab?.url))throw Error('Откройте музыку в исходном сервисе и включите трек.');
  const network=await chrome.runtime.sendMessage({op:'networkAudio',tabId:tab.id});
  if(network.error)throw Error(network.error);
  resetPreview();audioTrack=null;audioCandidates=[];document.getElementById('audioCandidates').hidden=true;
  const [before]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['playing.js']});
  const initial=SocialnetVK.track(before?.result?.raw);
  if(!initial)throw Error('Текущий трек не распознан. Включите нужную песню.');
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['find-audio.js']});
  const [after]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['playing.js']});
  if(SocialnetVK.track(after?.result?.raw)?.key!==initial.key)throw Error('Трек сменился во время поиска. Повторите поиск.');
  audioTrack={...initial,...SocialnetVK.coverFields([SocialnetVK.coverCandidate(before.result),SocialnetVK.coverCandidate(initial)])};
  const excluded=await chrome.runtime.sendMessage({op:'rejectedAudio',key:initial.key});
  const observed=(network.items||[]).filter(r=>r.direct).reverse();
  audioCandidates=[...new Map([...observed,...(Array.isArray(result?.result)?result.result:[])].filter(r=>SocialnetVK.audioURL(r.url)).map(r=>[r.url,r])).values()];audioTab=tab.id;
  audioCandidates=audioCandidates.filter(r=>!(excluded.urls||[]).includes(r.url));
  const select=document.getElementById('audioChoice');select.replaceChildren();
  const placeholder=document.createElement('option');placeholder.value='-1';placeholder.textContent='Выберите файл для прослушивания';select.append(placeholder);
  document.getElementById('candidateTrack').textContent=`Ищем песню: ${audioTrack.artist} — ${audioTrack.title}. Выбранный файл пока НЕ опознан.`;
  audioCandidates.forEach((r,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=`${i+1}. ${r.domain} — ${r.source}`;select.append(o);});
  document.getElementById('audioURL').value='';document.getElementById('audioURL').hidden=true;
  document.getElementById('audioCandidates').hidden=!audioCandidates.length;
  const streams=(network.items||[]).filter(r=>!r.direct).length;
  return audioCandidates.length?`Найдено файлов: ${audioCandidates.length}. Проверьте соответствие песне прослушиванием.`:streams?`Обнаружены потоковые запросы: ${streams} (DASH/HLS/MP4). Нажмите «Собрать DASH / HLS в файл». Для сборки необходим манифест, не только отдельные фрагменты.`:'Наблюдение за сетью этой вкладки включено на 30 минут. Закройте окно расширения, переключите песню и снова нажмите «Найти ссылки на аудио». Запросы до включения наблюдения могут быть недоступны.';
}

document.getElementById('showAudio').onclick=()=>{const r=audioCandidates[Number(document.getElementById('audioChoice').value)];if(!r)return;const box=document.getElementById('audioURL');box.value=r.url;box.hidden=false;box.focus();box.select();};
document.getElementById('hideAudio').onclick=()=>{const box=document.getElementById('audioURL');box.value='';box.hidden=true;};
document.getElementById('audioChoice').onchange=()=>{resetPreview();document.getElementById('hideAudio').onclick();};
document.getElementById('useAudio').onclick=()=>action(async()=>{
  const chosen=audioCandidates[Number(document.getElementById('audioChoice').value)];
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!chosen||tab?.id!==audioTab||!SocialnetVK.vkPage(tab.url))throw Error('Повторите поиск во вкладке источника.');
  if(!audioTrack||verified.disabled||!verified.checked)throw Error('Сначала прослушайте выбранный файл и подтвердите совпадение песни.');
  const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['playing.js']});
  const raw=result?.result?.raw;
  if(SocialnetVK.track(raw)?.key!==audioTrack.key)throw Error('В исходном сервисе уже играет другой трек. Повторите поиск: старая ссылка не будет присвоена новой песне.');
  const track={...audioTrack,url:SocialnetVK.audioURL(chosen.url),reason:''};
  if(!track?.url)throw Error('Текущий трек не распознан. Включите песню и повторите.');
  if(!confirm(`Вы проверили, что выбранный файл — именно ${track.artist} — ${track.title}? Сохранить эту связь?`))return 'Добавление отменено.';
  preview.pause();
  const r=await chrome.runtime.sendMessage({op:'collect',items:[track],label:document.getElementById('playlist').value});
  if(r.error)throw Error(r.error);
  return `Добавлен ${track.artist} — ${track.title}. В SocialNet обновите список.`;
});
document.getElementById("diagnose").onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!SocialnetVK.vkPage(tab?.url))throw Error("Откройте вкладку с музыкой и включите трек перед проверкой.");
  const [snapshot]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",files:["diagnose.js"]});
  if(typeof snapshot?.result!=="string")throw Error("Не удалось получить диагностику.");
  let transfer;
  try {
    const [probe]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",files:["playing.js"]});
    const parsed=SocialnetVK.track(probe?.result?.raw);
    transfer=`Передача в расширение: запись=${!!parsed}, поддерживаемая ссылка=${!!parsed?.url}.\n${SocialnetVK.audioDiagnostic(probe?.result?.raw?.url||probe?.result?.url)}`;
  }catch { transfer="Проверка передачи в расширение завершилась ошибкой."; }
  const report=document.getElementById("diagnostic");
  report.hidden=false;report.value='SocialNet · '+chrome.runtime.getManifest().version+'\n'+snapshot.result+'\n'+transfer;report.focus();report.select();
  return "Отчёт готов. Скопируйте выделенный текст и пришлите его в чат.";
});
document.getElementById("playing").onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!SocialnetVK.vkPage(tab?.url))throw Error("Откройте музыку в исходном сервисе и включите нужный трек.");
  const [snapshot]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",files:["playing.js"]});
  const playing=snapshot?.result;
  if(!playing||playing.error)throw Error(playing?.error||"Плеер не ответил.");
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:["core.js"]});
  const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id},files:["collect.js"]});
  let track;
  try{track=SocialnetVK.playingTrack(playing,scan?.result?.items||[]);}catch{return await findAudio();}
  const [latest]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['playing.js']});
  const current=SocialnetVK.playingTrack(latest?.result,scan?.result?.items||[]);
  if(current.key!==track.key||current.url!==track.url||current.stream!==track.stream)throw Error('Трек сменился во время сбора. Повторите добавление.');
  if(!confirm(`Добавить аудиофайл: ${track.artist} — ${track.title}?`))return "Добавление отменено.";
  const r=await chrome.runtime.sendMessage({op:"collect",items:[{...track,reason:""}],label:document.getElementById("playlist").value});
  if(r.error)throw Error(r.error);
  return `Добавлен текущий трек: ${track.artist} — ${track.title}. Доступных файлов: ${r.available}. В SocialNet обновите список.`;
});
async function action(fn){document.querySelectorAll("button").forEach(b=>b.disabled=true);try{status.textContent=await fn();}catch(e){status.textContent=e.message;}finally{document.querySelectorAll("button").forEach(b=>b.disabled=false);}}
document.getElementById("collect").onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!SocialnetVK.vkPage(tab?.url))throw Error("Откройте свою музыку или плейлист в исходном сервисе.");
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:["core.js"]});
  const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id},files:["collect.js"]});
  if(!scan?.result?.items?.length)throw Error("Записи не найдены. Откройте список треков и прокрутите его. Если список виден, формат страницы пока не поддерживается.");
  let playerStatus="";
  try {
    const [snapshot]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:"MAIN",files:["playing.js"]});
    const current=SocialnetVK.playingTrack(snapshot?.result,scan.result.items);
    if(scan.result.items.some(t=>t.key===current.key))scan.result.items=SocialnetVK.merge(scan.result.items,[current]);
  } catch(e) { playerStatus=e.message; }
  const r=await chrome.runtime.sendMessage({op:"collect",items:scan.result.items,sourceTab:tab.id,sourceTitle:scan.result.sourceTitle,label:document.getElementById("playlist").value});if(r.error)throw Error(r.error);
  return `Добавлено/обновлено: ${scan.result.items.length}. Всего: ${r.count}. Прямой аудиофайл доступен у ${r.available}. ${playerStatus}`;
});
document.getElementById("allow").onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});if(!SocialnetVK.destination(tab?.url))throw Error("Откройте вкладку SocialNet по HTTPS и повторите. Для локального запуска поддерживается HTTP на любом порту.");
  const r=await chrome.runtime.sendMessage({op:"allow",tabId:tab.id,origin:new URL(tab.url).origin});if(r.error)throw Error(r.error);
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:["core.js","bridge.js"]});
  await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['auto-import.js']});
  return "Разрешено на 2 часа. В SocialNet открыта очередь: отметьте записи и нажмите «Перенести выбранные в SocialNet». Аудио и обложки загружаются автоматически.";
});
document.getElementById("clear").onclick=()=>action(async()=>{const r=await chrome.runtime.sendMessage({op:"clear"});if(r.error)throw Error(r.error);return "Список удалён, доступ отключён.";});
document.getElementById('autoStart').onclick=()=>action(async()=>{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const r=await chrome.runtime.sendMessage({op:'autoStart',tabId:tab?.id,label:document.getElementById('playlist').value});
  if(r.error)throw Error(r.error);return r.status;
});
document.getElementById('autoStop').onclick=()=>action(async()=>{
  const r=await chrome.runtime.sendMessage({op:'autoStop'});if(r.error)throw Error(r.error);return r.status;
});
chrome.runtime.sendMessage({op:'autoStatus'}).then(r=>{document.getElementById('autoStatus').textContent=r.status||r.error;}).catch(()=>{});

document.getElementById('downloads').onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL('downloads.html')});
