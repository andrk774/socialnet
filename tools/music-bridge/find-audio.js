// Read only: no requests, cookies or player URL decoding.
(() => {
  const found=new Map();
  const now=Date.now(),origin=performance.timeOrigin||now-performance.now();
  function add(raw,source,time=0){
    try{
      const u=new URL(raw);
      if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return;
      if(!/(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net)$/i.test(u.hostname))return;
      if(!/\.(mp3|aac|m4a|ogg|flac|wav)$/i.test(u.pathname))return;
      const old=found.get(u.href);
      if(!old||time>old.time)found.set(u.href,{url:u.href,domain:u.hostname,source,time});
    }catch{}
  }
  // Retain resource entries that disappear from the performance buffer after it fills.
  // Installed only by explicit search, expires automatically; no fetch interception.
  let watch=window.__socialnetAudioResources;
  if(!watch||watch.until<now){
    watch?.observer?.disconnect();
    watch={until:now+1800000,items:[]};window.__socialnetAudioResources=watch;
    if(typeof PerformanceObserver!=='undefined'){
      watch.observer=new PerformanceObserver(batch=>{
        if(Date.now()>watch.until){watch.observer.disconnect();watch.items=[];return;}
        for(const e of batch.getEntries()){
          try{const u=new URL(e.name);if(/(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net)$/.test(u.hostname)&&/\.(mp3|aac|m4a|ogg|flac|wav)$/i.test(u.pathname))watch.items.push({name:e.name,time:origin+e.startTime});}catch{}
        }
        watch.items=watch.items.slice(-1000);
      });
      watch.observer.observe({type:'resource',buffered:true});
      setTimeout(()=>{watch.observer.disconnect();watch.items=[];},1800000);
    }
  }
  for(const e of watch.items)add(e.name,'Наблюдение страницы',e.time);
  for(const e of performance.getEntriesByType('resource'))add(e.name,'Сетевой ресурс',origin+e.startTime);
  for(const a of document.querySelectorAll('audio,video,source')){add(a.currentSrc,'Медиаэлемент',now);add(a.src,'Источник медиа',now);}
  for(const row of document.querySelectorAll('[data-audio]')){
    try{const raw=JSON.parse(row.getAttribute('data-audio'));if(Array.isArray(raw))add(raw[2],'Данные строки источника',now);}catch{}
  }
  for(const a of document.querySelectorAll('[href],[src]')){
    add(a.getAttribute('href'),'Ссылка страницы');add(a.getAttribute('src'),'Источник страницы');
  }
  try{const r=window.getAudioPlayer?.().getCurrentAudio?.();add(Array.isArray(r)?r[2]:r?.url,'Запись плеера');}catch{}
  return [...found.values()].filter(r=>!r.time||now-r.time<1800000).sort((a,b)=>b.time-a.time).slice(0,1000);
})();
