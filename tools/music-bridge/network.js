// Observe response metadata only for a source tab explicitly selected in the popup.
// No request headers, cookies, response bodies or decoding are read.
async function networkAudio(tabId){
  const tab=await chrome.tabs.get(tabId);
  if(!core.vkPage(tab.url))throw Error('Откройте вкладку источника.');
  const saved=await chrome.storage.session.get('audioWatch');
  let watch=saved.audioWatch;
  if(!watch||watch.tabId!==tabId||watch.until<Date.now())watch={tabId,until:Date.now()+30*60*1000,items:[]};
  watch.until=Date.now()+30*60*1000;
  await chrome.storage.session.set({audioWatch:watch});
  return {items:watch.items};
}
if(chrome.webRequest){
  chrome.webRequest.onResponseStarted.addListener(details=>{
    const task=writes.then(async()=>{
      const {audioWatch:watch}=await chrome.storage.session.get('audioWatch');
      if(!watch||watch.tabId!==details.tabId||watch.until<Date.now())return;
      if(details.statusCode<200||details.statusCode>=300)return;
      if(details.initiator&&!core.vkPage(details.initiator))return;
      const u=new URL(details.url);
      const mime=(details.responseHeaders?.find(h=>h.name.toLowerCase()==='content-type')?.value||'').split(';')[0].trim().toLowerCase();
      // Some CDNs return MP3/OGG as generic binary. Keep as candidates, not identified songs.
      const direct=!!core.audioURL(details.url)&&(/^(audio\/|application\/ogg$)/.test(mime)||mime==='application/octet-stream');
      const stream=!direct&&(['application/dash+xml','application/vnd.apple.mpegurl','application/x-mpegurl','audio/mp4'].includes(mime)||/\.(m3u8|mpd)$/i.test(u.pathname));
      if(!direct&&!stream)return;
      const item={url:details.url,domain:u.hostname,mime,direct,time:details.timeStamp,source:'Сеть расширения'};
      watch.items=watch.items.filter(x=>x.url!==item.url);watch.items.push(item);watch.items=watch.items.slice(-1000);
      await chrome.storage.session.set({audioWatch:watch});
    });
    writes=task.catch(()=>{});
  },{urls:['https://*.vkuseraudio.ru/*','https://*.vkuseraudio.net/*','https://*.vkuseraudio.com/*','https://*.useraudio.net/*','https://*.useraudio.com/*','https://*.vk-cdn.net/*','https://*.okcdn.ru/*']},['responseHeaders']);
}
