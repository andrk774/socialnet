// Runs in the service worker. Never infer track identity from request timing.
async function autoScan() {
  const {autoSource}=await chrome.storage.session.get('autoSource');
  if(!autoSource)return;
  if(autoSource.until<=Date.now()){
    await chrome.storage.session.remove('autoSource');
    if(chrome.scripting.unregisterContentScripts)await chrome.scripting.unregisterContentScripts({ids:['socialnet-observe']}).catch(()=>{});
    return;
  }
  try {
    const tab=await chrome.tabs.get(autoSource.tabId);
    if(!core.vkPage(tab.url))throw Error('Вкладка источника закрыта или перешла на другой сайт.');
    await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js']});
    const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id},files:['collect.js']});
    const [playing]=await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['playing.js']});
    const items=scan?.result?.items||[];
    // Only the URL stored in this exact player record is trusted automatically.
    const track=core.track(playing?.result?.raw);
    const playerURL=core.audioURL(track?.url)||core.audioURL(playing?.result?.url);
    const stream=track?.stream||(playing?.result?.source==='response-id'?core.streamURL(playing.result.url):null);
    const scanned=new Set(items.map(t=>t.key));
    if(track&&scanned.has(track.key)&&(playerURL||stream))items.push({...track,url:playerURL,stream,...core.coverFields([core.coverCandidate(playing.result),core.coverCandidate(track)])});
    const catalogue=await VKCatalogue.read();
    let merged=core.merge(catalogue,items,autoSource.label,core.playlistSource(tab.url,autoSource.label||scan?.result?.sourceTitle));
    if(track&&!scanned.has(track.key)&&(playerURL||stream))merged=core.merge(merged,[{...track,url:playerURL,stream,...core.coverFields([core.coverCandidate(playing.result),core.coverCandidate(track)])}]);
    merged=await excludeRejected(merged);
    await VKCatalogue.write(merged);
    await chrome.storage.session.set({autoStatus:`Автосбор: ${merged.length} записей, ${merged.filter(t=>t.url||t.stream).length} файлов и потоков. ${track&&!track.url&&!stream?'Текущему треку нужна проверка ссылки.':''}`});
  }catch(e){await chrome.storage.session.set({autoStatus:e.message});}
}
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name!=='socialnet-auto')return;
  const task=writes.then(autoScan);writes=task.catch(()=>{});
});
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(!popup(sender)||!['autoStart','autoStop','autoStatus'].includes(m.op))return;
  const task=writes.then(async()=>{
    if(m.op==='autoStart'){
      const tab=await chrome.tabs.get(m.tabId);
      if(!core.vkPage(tab.url))throw Error('Откройте музыку источника.');
      await chrome.storage.session.set({autoSource:{tabId:tab.id,label:core.clean(m.label,100),until:Date.now()+2*60*60*1000}});
      await chrome.storage.session.set({downloadQueueStopped:false});
      await chrome.alarms.create('socialnet-auto',{periodInMinutes:0.5});
      await networkAudio(tab.id);
      if(chrome.scripting.registerContentScripts){
        await chrome.scripting.unregisterContentScripts({ids:['socialnet-observe']}).catch(()=>{});
        await chrome.scripting.registerContentScripts([{id:'socialnet-observe',matches:['https://vk.ru/*','https://vk.com/*'],js:['observe.js'],world:'MAIN',runAt:'document_start',persistAcrossSessions:false}]);
      }
      await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['observe.js']});
      await autoScan();
    }
    if(m.op==='autoStop'){
      await chrome.storage.session.set({cancelStreamDownloads:Date.now()});
      const {autoSource}=await chrome.storage.session.get('autoSource');
      if(autoSource)await chrome.scripting.executeScript({target:{tabId:autoSource.tabId},func:()=>globalThis.__snClicker?.stop()}).catch(()=>{});
      await chrome.storage.session.remove(['autoSource','allowed']);
      if(autoSource)await chrome.storage.session.remove(`musicQueue:${autoSource.tabId}`);
      if(chrome.scripting.unregisterContentScripts)await chrome.scripting.unregisterContentScripts({ids:['socialnet-observe']}).catch(()=>{});
      await chrome.alarms.clear('socialnet-auto');
      for(const abort of transfers)abort();
      await chrome.storage.session.set({autoStatus:'Автосбор и разрешение переноса отключены.'});
    }
    const {autoStatus}=await chrome.storage.session.get('autoStatus');
    return {status:autoStatus||'Автосбор ещё не запущен.'};
  });
  writes=task.catch(()=>{});task.then(reply,e=>reply({error:e.message}));return true;
});
