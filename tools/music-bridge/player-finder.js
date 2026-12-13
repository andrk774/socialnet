/* Run as a DevTools Snippet in the source tab. Reads page state; makes no requests. */
(() => {
  'use strict';
  const slot='__socialnetPlayerFinder';
  window[slot]?.close?.();
  const records=new Map();
  let resourceSince=0;
  let onlyVkAudio=false;
  let timer=null, observer=null, current=null, closed=false;
  const host=document.createElement('div');
  host.style.cssText='position:fixed;right:16px;top:16px;z-index:2147483647;width:min(620px,95vw);';
  const root=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=':host{font:14px/1.45 system-ui;color:#18212c}section{background:white;border:2px solid #2787f5;border-radius:12px;padding:16px;box-shadow:0 8px 40px #0005;max-height:85vh;overflow:auto}h2{margin:0 0 8px}button{padding:8px;margin:4px;border:1px solid #ccc;border-radius:6px;cursor:pointer}article{border-top:1px solid #ddd;padding:10px 0;overflow-wrap:anywhere}small{color:#657180}textarea{box-sizing:border-box;width:100%;height:75px}';
  root.append(style);
  const panel=document.createElement('section');root.append(panel);
  function el(tag,text,parent=panel){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;parent.append(node);return node;}
  el('h2','Поиск плеера и аудиоссылок · v4');
  el('small','Запустите песню и нажмите «Проверить». Ссылки видны только здесь. Ресурсы страницы могут относиться к рекламе или видео.');
  const controls=el('div');
  const status=el('p','');
  const info=el('p','');
  const list=el('div');
  const output=el('textarea');output.hidden=true;output.readOnly=true;output.setAttribute('aria-label','Ссылка или безопасный отчёт');
  function button(label,fn,parent=controls){const b=el('button',label,parent);b.onclick=fn;return b;}
  function classify(raw){
    try {
      const u=new URL(raw,location.href);
      if(!['https:','http:','blob:'].includes(u.protocol)||u.username||u.password)return null;
      if(u.protocol==='blob:')return {url:u.href,type:'blob — внутренний источник',host:'blob',ext:''};
      const ext=/\.([a-z0-9]{1,8})$/i.exec(u.pathname)?.[1]?.toLowerCase()||'';
      if(/(^|\.)mradx\.net$/i.test(u.hostname))return null;
      if(/\/bb[123]\.mp3$/i.test(u.pathname))return null;
      if(/(^|\.)vk\.(ru|com)$/i.test(u.hostname)&&/\/audio_api_unavailable\.mp3$/i.test(u.pathname))return null;
      const type=ext==='m3u8'?'HLS-плейлист':ext==='mpd'?'DASH-плейлист':/^(mp3|m4a|aac|ogg|opus|wav|flac)$/.test(ext)?'аудиофайл':/^(ts|m4s)$/.test(ext)?'сегмент потока':/^(mp4|webm)$/.test(ext)?'медиаконтейнер':'формат неизвестен';
      const vkAudio=/(^|\.)vkuseraudio\.(ru|net|com)$/i.test(u.hostname);
      return {url:u.href,type,host:u.hostname,ext,vkAudio};
    }catch{return null;}
  }
  function add(raw,source,strong=false){
    if(typeof raw!=='string'||!raw.trim())return;
    const value=classify(raw);if(!value||(!strong&&!value.vkAudio&&value.type==='формат неизвестен'))return;
    let record=records.get(value.url);
    if(!record){if(records.size>=300)return;record={...value,sources:new Set()};records.set(value.url,record);}
    record.sources.add(source);
  }
  function scalar(value){return typeof value==='string'||typeof value==='number'?String(value):'';}
  function inspectPlayer(){
    current=null;
    try {
      const player=window.getAudioPlayer?.();
      const raw=player?.getCurrentAudio?.();
      if(Array.isArray(raw))current={id:scalar(raw[0]),owner:scalar(raw[1]),title:scalar(raw[3]),artist:scalar(raw[4])};
      else if(raw&&typeof raw==='object')current={id:scalar(raw.id),owner:scalar(raw.owner_id),title:scalar(raw.title),artist:scalar(raw.artist)};
      const url=Array.isArray(raw)?raw[2]:raw?.url;
      if(current)add(url,'Текущая запись getAudioPlayer',true);
      info.textContent=current?`Плеер источника: ${current.artist} — ${current.title}; ID ${current.owner}_${current.id}`:'getAudioPlayer не предоставил запись. Проверяются медиаэлементы и сетевые ресурсы.';
    }catch{info.textContent='Ошибка чтения getAudioPlayer. Остальные источники проверяются.';}
    const meta=navigator.mediaSession?.metadata;
    if(meta&&!current)info.textContent+=` MediaSession: ${meta.artist||''} — ${meta.title||''}.`;
  }
  function resource(entry){
    if(entry.startTime<resourceSince)return;
    add(entry.name,'Сетевой ресурс (связь с песней не подтверждена)',entry.initiatorType==='audio'||entry.initiatorType==='video');
  }
  function scan(){
    if(closed)return;
    inspectPlayer();
    for(const a of document.querySelectorAll('audio,video')){
      const name=`${a.tagName}: ${a.paused?'пауза':'воспроизведение'}`;
      add(a.currentSrc||a.getAttribute('src'),name,true);
      for(const s of a.querySelectorAll('source[src]'))add(s.src,name,true);
    }
    for(const row of document.querySelectorAll('[data-audio]')){
      try{const a=JSON.parse(row.getAttribute('data-audio'));add(Array.isArray(a)?a[2]:a?.url,'Запись в списке источника',true);}catch{}
    }
    for(const a of document.querySelectorAll('a[download][href]'))add(a.href,'Ссылка download');
    for(const a of document.querySelectorAll('[href],[src]')){
      for(const attr of ['href','src']){
        const raw=a.getAttribute(attr);
        if(raw&&classify(raw)?.vkAudio)add(raw,'Адрес vkuseraudio на странице (связь с песней не подтверждена)',true);
      }
    }
    performance.getEntriesByType('resource').forEach(resource);
    render();
  }
  function render(){
    const visible=[...records.values()].filter(r=>!onlyVkAudio||r.vkAudio);
    list.replaceChildren();status.textContent=`Найдено адресов: ${records.size}. Показано: ${visible.length}${onlyVkAudio?' (только vkuseraudio)':''}. ${timer?'Наблюдение включено.':'Наблюдение выключено.'}`;
    if(!visible.length)el('p','Подходящих адресов пока нет. Включите другой трек при работающем наблюдении.',list);
    for(const r of visible.sort((a,b)=>Number(!!b.vkAudio)-Number(!!a.vkAudio))){
      const row=el('article',undefined,list);
      el('b',`${r.type} · ${r.host}`,row);
      el('div',[...r.sources].join('; '),row);
      if(r.vkAudio)el('small','Аудиосервер источника. Сравните воспроизведение с нужной песней: возможна предзагрузка другого трека.',row);
      button('Показать ссылку',()=>{output.hidden=false;output.value=r.url;output.focus();output.select();},row);
    }
  }
  function safeReport(){
    return {version:4,playerFound:!!current,playerFields:current?Object.fromEntries(Object.entries(current).map(([k,v])=>[k,!!v])):null,
      candidates:[...records.values()].map(r=>({type:r.type,domain:r.host,extension:r.ext,sources:[...r.sources]})),
      note:'URL, пути, параметры запросов, названия песен и идентификаторы исключены. Наличие ресурса не доказывает его связь с текущей песней. Скачивание не проверялось.'};
  }
  button('Проверить',scan);
  button('Найти vkuseraudio',()=>{onlyVkAudio=true;output.hidden=true;output.value='';scan();});
  button('Показать все источники',()=>{onlyVkAudio=false;render();});
  const watch=button('Наблюдать',()=>{
    if(timer){clearInterval(timer);timer=null;observer?.disconnect();observer=null;watch.textContent='Наблюдать';render();return;}
    timer=setInterval(scan,2000);
    try{observer=new PerformanceObserver(entries=>{entries.getEntries().forEach(resource);render();});observer.observe({type:'resource',buffered:true});}catch{}
    watch.textContent='Остановить';scan();
  });
  button('Очистить',()=>{resourceSince=performance.now();records.clear();output.value='';output.hidden=true;render();});
  button('Скрыть ссылку / отчёт',()=>{output.value='';output.hidden=true;});
  button('Вставить адрес из Сети',()=>{
    const raw=window.prompt('Вставьте URL запроса из DevTools → Сеть. Адрес останется только в этой вкладке.');
    if(!raw)return;
    const value=classify(raw);
    if(!value||!value.vkAudio){status.textContent='Нужен адрес аудиосервера *.vkuseraudio.ru/net/com. Служебные адреса и реклама исключены.';return;}
    add(raw,'Вручную из DevTools (связь с песней проверяет пользователь)',true);render();
  });
  el('small','Если запрос виден в «Сети», но отсутствует здесь, скопируйте его URL и нажмите «Вставить адрес из Сети». Скрипт страницы не видит все запросы worker. Служебные bb1–3, audio_api_unavailable и mradx.net исключены.');
  button('Отчёт без полных ссылок',()=>{output.hidden=false;output.value=JSON.stringify(safeReport(),null,2);output.focus();output.select();});
  function close(){closed=true;if(timer)clearInterval(timer);observer?.disconnect();host.remove();if(window[slot]?.close===close)delete window[slot];}
  button('Закрыть',close);
  document.documentElement.append(host);window[slot]={scan,close,report:safeReport};watch.onclick();
})();
