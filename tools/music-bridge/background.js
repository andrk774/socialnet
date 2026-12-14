importScripts("core.js");
importScripts('id-lookup.js');
importScripts('stream-parser.js','stream-builder.js');
const core=SocialnetVK;
importScripts('checkpoints.js','catalogue-store.js');
let writes=Promise.resolve();const transfers=new Set();
importScripts('network.js');
async function excludeRejected(items){const {rejectedAudio={}}=await chrome.storage.session.get('rejectedAudio');return items.map(t=>(rejectedAudio[t.key]||[]).some(u=>u===t.url||u===t.stream)?{...t,url:null,stream:null,reason:'Файл отклонён: звучит другая песня. Найдите и проверьте другой источник.'}:t);}
async function parseDashInTab(tabId,text,url){
  await chrome.scripting.executeScript({target:{tabId},files:['stream-parser.js']});
  const [value]=await chrome.scripting.executeScript({target:{tabId},func:(xml,source)=>StreamParser.dash(xml,source),args:[text,url]});
  if(!value?.result)throw Error('Не удалось разобрать DASH во вкладке.');return value.result;
}
function popup(sender){return sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL("popup.html");}
function lookupPage(sender){return sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('lookup.html');}
async function permitted(sender){
  if(sender.id!==chrome.runtime.id||sender.frameId!==0||!core.destination(sender.url))return false;
  const {allowed}=await chrome.storage.session.get("allowed");
  return allowed?.tabId===sender.tab?.id&&allowed.origin===new URL(sender.url).origin&&allowed.until>Date.now();
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(['autoStart','autoStop','autoStatus','trackPoll','trackCancel','queueGet','queueSave','queueStop','queueReload','trackPrepare'].includes(m.op))return;
  const run=async()=>{
    if(sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('assembler.html')&&m.op==='streamManifests'){
      const {audioWatch,idLookupStream}=await chrome.storage.session.get(['audioWatch','idLookupStream']);
      const items=audioWatch&&audioWatch.until>Date.now()?audioWatch.items.filter(x=>['application/dash+xml','application/vnd.apple.mpegurl','application/x-mpegurl'].includes(x.mime)):[];
      if(idLookupStream?.until>Date.now()&&VKTrackLookup.streamURL(idLookupStream.url))items.push(idLookupStream);
      return {items};
    }
    if(lookupPage(sender)&&m.op==='lookupStream'){
      const key=VKTrackLookup.identity(m.key),url=VKTrackLookup.streamURL(m.url);
      if(!url)throw Error('Неподдерживаемый адрес потока.');
      await chrome.storage.session.set({idLookupStream:{key,url,title:core.clean(m.title),domain:new URL(url).hostname,
        mime:new URL(url).pathname.toLowerCase().endsWith('.mpd')?'application/dash+xml':'application/vnd.apple.mpegurl',time:Date.now(),until:Date.now()+10*60*1000}});
      return {};
    }
    if(popup(sender)||(lookupPage(sender)&&m.op==='collect')){
      if(m.op==='rejectedAudio'){const {rejectedAudio={}}=await chrome.storage.session.get('rejectedAudio');return {urls:rejectedAudio[m.key]||[]};}
      if(m.op==='rejectAudio'){
        if(!/^-?\d+_\d+$/.test(m.key)||!(core.audioURL(m.url)||core.streamURL(m.url)))throw Error('Некорректный кандидат.');
        const {rejectedAudio={}}=await chrome.storage.session.get('rejectedAudio');const catalogue=await VKCatalogue.read();
        rejectedAudio[m.key]=[...new Set([...(rejectedAudio[m.key]||[]),m.url])].slice(-100);
        await chrome.storage.session.set({rejectedAudio});await VKCatalogue.write(await excludeRejected(catalogue));return {};
      }
      if(m.op==='networkAudio')return networkAudio(m.tabId);
      if(m.op==='checkpoint')return {queue:await VKCheckpoint.read()};
      if(m.op==='resumeQueue'){
        const tab=await chrome.tabs.get(m.tabId),saved=await VKCheckpoint.read();
        if(!saved||!core.vkPage(tab.url)||new URL(tab.url).origin+new URL(tab.url).pathname!==saved.source)throw Error('Откройте ту же страницу музыки источника, на которой была сохранена очередь.');
        const {autoSource}=await chrome.storage.session.get('autoSource');
        if(autoSource?.tabId!==tab.id||autoSource.until<=Date.now())throw Error('Сначала включите автосбор для этой вкладки.');
        await chrome.storage.session.set({[`musicQueue:${tab.id}`]:{...saved,until:autoSource.until,resume:false}});return {};
      }
      if(m.op==="clear"){for(const abort of transfers)abort();await chrome.storage.session.set({cancelStreamDownloads:Date.now()});await chrome.alarms.clear('socialnet-auto');await chrome.storage.session.clear();await VKCheckpoint.clear();await VKCatalogue.clear();return {};}
      if(m.op==="allow"){
        const tab=await chrome.tabs.get(m.tabId);if(!core.destination(tab.url)||new URL(tab.url).origin!==m.origin)throw Error("Откройте вкладку SocialNet");
        for(const abort of transfers)abort();await chrome.storage.session.set({allowed:{tabId:m.tabId,origin:m.origin,until:Date.now()+2*60*60*1000}});return {};
      }
      if(m.op==="collect"){
        if(!Array.isArray(m.items)||m.items.length>5000)throw Error("Слишком большой список");
        const items=m.items.filter(t=>t&&/^(-?\d+)_(\d+)$/.test(t.key)).map(t=>({key:t.key,title:core.clean(t.title),artist:core.clean(t.artist),url:core.audioURL(t.url),stream:core.streamURL(t.stream)||core.streamURL(t.url),duration:Number(t.duration)>0?Number(t.duration):null,...core.coverFields([core.coverCandidate(t)]),reason:core.clean(t.reason),playlists:[]})).filter(t=>t.title);
        const tab=Number.isInteger(m.sourceTab)?await chrome.tabs.get(m.sourceTab):null;
        const source=tab&&core.playlistSource(tab.url,m.label||m.sourceTitle);
        const catalogue=core.merge(await VKCatalogue.read(),items,core.clean(m.label,100),source);
        const filtered=await excludeRejected(catalogue);await VKCatalogue.write(filtered);return {count:filtered.length,available:filtered.filter(t=>t.url||t.stream).length,itemAvailable:items.length===1&&filtered.some(t=>t.key===items[0].key&&!!(t.url||t.stream)&&(t.url||t.stream)===(items[0].url||items[0].stream))};
      }
    }
    if(m.op==='clearSources'&&await permitted(sender)){
      for(const abort of transfers)abort();
      await chrome.storage.session.set({cancelStreamDownloads:Date.now()});
      await chrome.alarms.clear('socialnet-auto');
      await VKCatalogue.clear();
      await chrome.storage.session.remove(['catalogue','audioWatch','autoSource','autoStatus','rejectedAudio','idLookupStream']);
      return {items:[]};
    }
    if(m.op==='collectBatch'&&sender.id===chrome.runtime.id&&sender.frameId===0&&core.vkPage(sender.url)){
      const {autoSource}=await chrome.storage.session.get('autoSource');const catalogue=await VKCatalogue.read();
      if(autoSource?.tabId!==sender.tab?.id||autoSource.until<=Date.now())throw Error('Сбор отключён.');
      if(!Array.isArray(m.items)||m.items.length>5000)throw Error('Слишком большой список.');
      const items=m.items.filter(t=>t&&/^-?\d+_\d+$/.test(t.key)).map(t=>({key:t.key,title:core.clean(t.title),artist:core.clean(t.artist),url:core.audioURL(t.url),stream:core.streamURL(t.stream)||core.streamURL(t.url),duration:Number(t.duration)>0?Number(t.duration):null,...core.coverFields([core.coverCandidate(t)]),reason:core.clean(t.reason),playlists:[]})).filter(t=>t.title);
      const merged=await excludeRejected(core.merge(catalogue,items,autoSource.label,core.playlistSource(sender.url,autoSource.label)));
      await VKCatalogue.write(merged);return {count:merged.length,available:merged.filter(t=>t.url||t.stream).length};
    }
    if(m.op==="catalogue"&&await permitted(sender)){
      const catalogue=await VKCatalogue.read();
      // Expose only opaque revisions, never signed source URLs, to the website.
      const revision=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value||''))),b=>b.toString(16).padStart(2,'0')).join('');
      return {items:await Promise.all(catalogue.map(async({url,stream,cover,...t})=>({...t,source_revision:await revision(url||stream),cover_revision:await revision(cover),available:!!(url||stream),is_stream:!!stream,has_cover:!!(cover||t.had_cover)})))};
    }
    throw Error("Разрешите перенос через значок расширения в этой вкладке SocialNet.");
  };
  // Serialize mutations to avoid dropping tracks when two popup actions overlap.
  const task=writes.then(run);writes=task.catch(()=>{});task.then(reply,e=>reply({error:e.message}));return true;
});
importScripts('automation.js');
importScripts('download-history.js');
importScripts('track-download.js');
importScripts('queue-control.js');
chrome.runtime.onConnect.addListener(port=>{
  if(port.name!=="vk-audio")return;
  let started=false,ack=null;
  const controller=new AbortController();const abort=()=>{controller.abort();if(ack){ack();ack=null;}};transfers.add(abort);
  const timer=setTimeout(abort,180000);
  const clean=()=>{clearTimeout(timer);transfers.delete(abort);controller.abort();if(ack){ack();ack=null;}};
  port.onDisconnect.addListener(clean);
  port.onMessage.addListener(m=>{
    if(m.op==="ack"){ack?.();ack=null;return;}
    if(started||!["audio","cover"].includes(m.op))return;started=true;
    void (async()=>{
      if(!await permitted(port.sender))throw Error("Доступ к этой вкладке не разрешён или истёк.");
      const catalogue=await VKCatalogue.read();const track=catalogue.find(t=>t.key===m.key);
      const cover=m.op==="cover",limit=cover?5*1024*1024:core.MAX_BYTES;
      const stream=!cover&&!core.audioURL(track?.url)&&core.streamURL(track?.stream);
      const url=cover?core.coverURL(track?.cover):core.audioURL(track?.url)||stream;if(!url)throw Error(cover?"У трека нет доступной обложки. Обновите список в исходном сервисе.":"Нет подтверждённого источника аудио. Обновите список на странице источника.");
      // URL is from the collected catalogue only. No cookies, redirects or arbitrary fetch proxy.
      let res;
      if(stream){
        const assembled=await StreamBuilder.build(stream,{signal:controller.signal,expectedDuration:track.duration,
          parseDash:(text,source)=>parseDashInTab(port.sender.tab.id,text,source),onProgress:p=>port.postMessage({type:'progress',...p})});
        if(!await permitted(port.sender)||controller.signal.aborted)throw Error('Перенос остановлен или доступ истёк.');
        res=new Response(assembled.data,{headers:{'content-type':assembled.mime,'content-length':String(assembled.data.length)}});
      }else res=await fetch(url,{credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:controller.signal});
      if(!res.ok)throw Error(`Не удалось получить файл (HTTP ${res.status}). Обновите список в исходном сервисе.`);
      let mime=(res.headers.get("content-type")||"").split(";")[0].toLowerCase();
      if(!(cover?["image/jpeg","image/png","image/gif"]:["audio/mpeg","audio/mp3","audio/aac","audio/aacp","audio/mp4","audio/x-m4a","audio/ogg","application/ogg","audio/flac","audio/x-flac","audio/wav","audio/x-wav","application/octet-stream"]).includes(mime))throw Error(cover?"Формат обложки не поддерживается: нужны JPEG, PNG или GIF.":"Ответ источника не является поддерживаемым аудиофайлом.");
      if(Number(res.headers.get("content-length"))>limit)throw Error(cover?"Обложка больше 5 МБ.":"Аудиофайл больше 50 МБ.");
      const reader=res.body.getReader();let bytes=0,index=0,headSize=0;const head=[];
      while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>limit)throw Error(cover?"Обложка больше 5 МБ.":"Аудиофайл больше 50 МБ.");
        if(!cover&&headSize<256*1024){const part=value.slice(0,256*1024-headSize);head.push(part);headSize+=part.length;}
        for(let n=0;n<value.length;n+=65536){
          if(controller.signal.aborted)throw Error("Перенос остановлен");
          const part=value.subarray(n,n+65536);let binary="";for(const b of part)binary+=String.fromCharCode(b);
          await new Promise(resolve=>{ack=resolve;port.postMessage({type:"chunk",index:index++,data:btoa(binary)});});
        }
      }
      if(!bytes)throw Error("Сервис вернул пустой файл.");
      let ext=cover?({"image/jpeg":"jpg","image/png":"png","image/gif":"gif"}[mime]):null;
      if(!cover){const data=new Uint8Array(headSize);let offset=0;for(const part of head){data.set(part,offset);offset+=part.length;}const format=core.audioFormat(data);mime=format.mime;ext=format.ext;}
      port.postMessage({type:"done",bytes,mime,ext});
    })().catch(e=>{try{port.postMessage({type:"error",error:e.name==="AbortError"?"Загрузка прервана или истекло время ожидания. Повторите попытку.":e.message});}catch{}}).finally(clean);
  });
});
