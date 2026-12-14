/* Dedicated extension page: the token never crosses into source's page or extension storage. */
(()=>{
 const $=id=>document.getElementById(id);
 let result=null,source='',generation=0,controller=null,busy=false,saved=false;
 const key=()=>{try{return VKTrackLookup.identity($('trackId').value);}catch{return null;}};
 function controls(){
  const valid=!!key();
  $('searchPage').disabled=busy||!valid||!$('vkTab').value;
  $('searchApi').disabled=busy||!valid||!$('apiToken').value.trim();
  $('openVk').disabled=busy||!valid;$('refreshTabs').disabled=busy;$('vkTab').disabled=busy;
  $('addTrack').disabled=busy||saved||!(result?.track.url||result?.stream);
  $('downloadTrack').disabled=busy||!(result?.track.url||result?.stream);
  $('previewTrack').disabled=busy||!result?.track.url;
  $('assembleTrack').disabled=busy||!result?.stream;$('cancelLookup').hidden=!busy||!controller;
 }
 function clear(){
  generation++;controller?.abort();controller=null;busy=false;result=null;saved=false;
  $('trackPreview').pause();$('trackPreview').removeAttribute('src');$('trackPreview').load();$('trackPreview').hidden=true;
  $('cover').removeAttribute('src');$('cover').hidden=true;$('result').hidden=true;controls();
 }
 function render(found,from){
  result=found;source=from;saved=false;
  const t=result.track;
  $('resultTitle').textContent=t.title;$('resultArtist').textContent=t.artist;
  $('resultDetails').textContent=`ID ${t.key} · ${source}${t.duration?` · ${Math.round(t.duration)} с`:''}`;
  $('resultAvailability').textContent=t.url?'Найден адрес аудиофайла. Можно прослушать и добавить в перенос.':result.reason;
  if(t.cover){$('cover').src=t.cover;$('cover').hidden=false;}
  $('assembleTrack').hidden=!result.stream;$('result').hidden=false;controls();
 }
 async function tabs(){
  const previous=$('vkTab').value;
  const found=(await chrome.tabs.query({url:['https://vk.ru/*','https://*.vk.ru/*','https://vk.com/*','https://*.vk.com/*']}))
   .filter(t=>SocialnetVK.vkPage(t.url)).sort((a,b)=>(b.lastAccessed||0)-(a.lastAccessed||0));
  $('vkTab').replaceChildren();
  if(!found.length){const option=document.createElement('option');option.value='';option.textContent='Нет открытых вкладок источника';$('vkTab').append(option);}
  for(const tab of found){const option=document.createElement('option');option.value=String(tab.id);option.textContent=tab.title||new URL(tab.url).hostname;$('vkTab').append(option);}
  if(found.some(t=>String(t.id)===previous))$('vkTab').value=previous;
  controls();
 }
 async function search(from){
  if(busy)return;
  const id=key();if(!id){$('lookupStatus').textContent='Введите полный ID: владелец_трек.';return;}
  let token=from==='api'?$('apiToken').value.trim():'';
  if(from==='api')$('apiToken').value='';
  clear();const epoch=generation;controller=new AbortController();const signal=controller.signal;busy=true;controls();
  $('lookupStatus').textContent=from==='api'?'Запрашиваем трек у источника…':'Ищем точный ID во вкладке источника…';
  try{
   let found;
   if(from==='api')found=await VKTrackLookup.request(id,token,{signal});
   else{
    const tabId=Number($('vkTab').value),tab=await chrome.tabs.get(tabId);
    if(!SocialnetVK.vkPage(tab.url))throw Error('Выбранная вкладка больше не открыта на сайте источника.');
    let raw;
    try{const rows=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:VKTrackLookup.pageRecord,args:[id]});raw=rows?.[0]?.result;}
    catch{throw Error('Не удалось прочитать вкладку. Обновите вкладку с музыкой и повторите поиск.');}
    if(!raw)throw Error('Этот ID не найден среди загруженных записей. Откройте трек в исходном сервисе и запустите его, затем повторите поиск.');
    found=VKTrackLookup.record(raw,id);
   }
   if(epoch!==generation||signal.aborted)return;
   render(found,from==='api'?'API источника':'Открытая вкладка источника');
   $('lookupStatus').textContent=found.track.url?'Трек найден.':found.reason;
  }catch(e){if(epoch===generation)$('lookupStatus').textContent=e.message||'Поиск не завершён.';}
  finally{token='';if(epoch===generation){busy=false;controller=null;controls();}}
 }
 $('trackId').oninput=()=>{clear();$('lookupStatus').textContent=key()?'ID принят. Выберите способ поиска.':'Введите полный ID: владелец_трек.';};
 $('apiToken').oninput=controls;$('vkTab').onchange=controls;
 $('searchApi').onclick=()=>search('api');$('searchPage').onclick=()=>search('page');
 $('refreshTabs').onclick=()=>tabs().catch(()=>{$('lookupStatus').textContent='Не удалось обновить список вкладок.';});
 $('openVk').onclick=async()=>{const id=key();if(id)try{await chrome.tabs.create({url:`https://vk.ru/audio${id}`});}catch{$('lookupStatus').textContent='Не удалось открыть источник.';}};
 $('cancelLookup').onclick=()=>{clear();$('lookupStatus').textContent='Поиск отменён.';};
 $('clearResult').onclick=()=>{clear();$('apiToken').value='';controls();$('lookupStatus').textContent='Результат очищен.';};
 $('previewTrack').onclick=async()=>{
  if(!result?.track.url)return;const epoch=generation;
  const audio=$('trackPreview');audio.src=result.track.url;audio.hidden=false;
  try{await audio.play();}catch{if(epoch===generation)$('lookupStatus').textContent='Не удалось начать прослушивание. Попробуйте кнопку Play в плеере или обновите ссылку поиском.';}
 };
 $('trackPreview').onerror=()=>{if(result)$('lookupStatus').textContent='Аудиофайл не открылся. Ссылка могла устареть или требовать дополнительных прав. Повторите поиск.';};
 $('cover').onerror=()=>{$('cover').hidden=true;};
 $('addTrack').onclick=async()=>{
  if(busy||saved||!(result?.track.url||result?.stream)||result.track.key!==key())return;
  const epoch=generation,track=result.track;busy=true;controls();
  try{const reply=await chrome.runtime.sendMessage({op:'collect',items:[track],label:$('playlistLabel').value});
   if(epoch!==generation)return;
   if(reply?.error)throw Error(reply.error);
   if(!reply?.itemAvailable)throw Error('Источник не добавлен: возможно, этот файл ранее отмечен как другая песня.');
   saved=true;$('lookupStatus').textContent='Добавлено в список переноса. Теперь откройте SocialNet и получите обновлённый список.';
  }catch(e){if(epoch===generation)$('lookupStatus').textContent=e.message||'Не удалось добавить трек.';}
  finally{if(epoch===generation){busy=false;controls();}}
 };
 $('downloadTrack').onclick=async()=>{
  if(busy||!(result?.track.url||result?.stream)||result.track.key!==key())return;
  const epoch=generation,track=result.track;
  busy=true;controls();
  try{const reply=await chrome.runtime.sendMessage({op:'collect',items:[track],label:$('playlistLabel').value});
   if(epoch!==generation)return;
   if(reply?.error||!reply?.itemAvailable)throw Error(reply?.error||'Источник не добавлен.');
   await chrome.tabs.create({url:chrome.runtime.getURL(`downloads.html?auto=1&key=${encodeURIComponent(track.key)}`)});
  }catch(e){$('lookupStatus').textContent=e.message||'Не удалось открыть скачивание.';}finally{busy=false;controls();}
 };
 $('assembleTrack').onclick=async()=>{
  if(busy||!result?.stream||result.track.key!==key())return;
  const epoch=generation;busy=true;controls();
  try{const reply=await chrome.runtime.sendMessage({op:'lookupStream',key:result.track.key,url:result.stream,title:result.track.title});
   if(reply?.error)throw Error(reply.error);if(epoch===generation)await chrome.tabs.create({url:chrome.runtime.getURL('assembler.html')});
  }catch(e){if(epoch===generation)$('lookupStatus').textContent=e.message||'Не удалось открыть сборщик.';}
  finally{if(epoch===generation){busy=false;controls();}}
 };
 window.addEventListener('pagehide',()=>{controller?.abort();$('apiToken').value='';$('trackPreview').pause();});
 controls();tabs().catch(()=>{$('lookupStatus').textContent='Вкладки источника недоступны. Можно открыть источник или воспользоваться API.';});
})();
