/* No source cookies, tokens, hidden APIs or URL decoding. Only data exposed in the page. */
globalThis.SocialnetVK = (() => {
  const MAX_BYTES = 50 * 1024 * 1024;
  // Identify bytes, never trust a .mp3 suffix or an HTTP MIME alone.
  // complete=true also validates every ADTS frame (local files / assembled AAC).
  function audioFormat(b, complete=false) {
    if(!b || b.length<8)throw Error('Файл слишком короткий для определения аудиоформата.');
    const ascii=(at,s)=>[...s].every((c,i)=>b[at+i]===c.charCodeAt(0));
    let at=0;
    if(ascii(0,'ID3')){
      if(b.length<10||[6,7,8,9].some(i=>b[i]&128))throw Error('Некорректный заголовок ID3.');
      at=10+((b[6]<<21)|(b[7]<<14)|(b[8]<<7)|b[9])+(b[3]===4&&(b[5]&16)?10:0);
      if(at+8>b.length)throw Error('После ID3 недостаточно данных для проверки формата.');
    }
    if(b[at]===255&&(b[at+1]&0xf6)===0xf0){
      const rates=[96000,88200,64000,48000,44100,32000,24000,22050,16000,12000,11025,8000,7350];
      let pos=at,frames=0,samples=0,rate=0,channels=0,profile=0;
      while(pos<b.length){
        if(b.length-pos<7){if(!complete)break;throw Error('Оборванный заголовок AAC.');}
        if(b[pos]!==255||(b[pos+1]&0xf6)!==0xf0)throw Error('Повреждённая последовательность AAC.');
        const sampleRate=rates[(b[pos+2]>>2)&15],channel=(b[pos+2]&1)*4+(b[pos+3]>>6);
        const objectType=(b[pos+2]>>6)+1,header=(b[pos+1]&1)?7:9;
        const size=((b[pos+3]&3)<<11)|(b[pos+4]<<3)|(b[pos+5]>>5);
        if(!sampleRate||size<=header)throw Error('Некорректный AAC-кадр.');
        if(frames&&(rate!==sampleRate||channels!==channel||profile!==objectType))throw Error('Смена параметров AAC внутри файла не поддерживается.');
        if(pos+size>b.length){if(!complete)break;throw Error('AAC-файл получен не полностью.');}
        rate=sampleRate;channels=channel;profile=objectType;
        samples+=1024*((b[pos+6]&3)+1);frames++;pos+=size;
        if(!complete&&frames===2)break;
      }
      if(frames<(complete?1:2))throw Error('Недостаточно полных AAC-кадров для проверки.');
      return {ext:'aac',mime:'audio/aac',codec:profile===2?'AAC-LC':'AAC',sampleRate:rate,
        channels:channels===7?8:channels,frames,duration:complete?samples/rate:null};
    }
    function mp3Frame(pos){
      if(pos+4>b.length||b[pos]!==255||(b[pos+1]&0xe0)!==0xe0)return null;
      const ver=(b[pos+1]>>3)&3,layer=(b[pos+1]>>1)&3,br=b[pos+2]>>4,sr=(b[pos+2]>>2)&3;
      if(ver===1||layer!==1||!br||br===15||sr===3)return null;
      const rate=[44100,48000,32000][sr]/(ver===3?1:ver===2?2:4);
      const kbps=(ver===3?[0,32,40,48,56,64,80,96,112,128,160,192,224,256,320]:[0,8,16,24,32,40,48,56,64,80,96,112,128,144,160])[br];
      return Math.floor((ver===3?144:72)*kbps*1000/rate)+((b[pos+2]>>1)&1);
    }
    const frame=mp3Frame(at);
    if(frame&&mp3Frame(at+frame))return {ext:'mp3',mime:'audio/mpeg',codec:'MP3'};
    if(ascii(at,'fLaC'))return {ext:'flac',mime:'audio/flac',codec:'FLAC'};
    if(ascii(at,'RIFF')&&ascii(at+8,'WAVE'))return {ext:'wav',mime:'audio/wav',codec:'WAVE'};
    if(ascii(at,'OggS'))return {ext:'ogg',mime:'audio/ogg',codec:'Ogg'};
    if(ascii(at+4,'ftyp'))return {ext:'m4a',mime:'audio/mp4',codec:'MP4'};
    throw Error('Аудиоформат не подтверждён содержимым файла.');
  }
  async function probeAudio(url, fetcher=fetch) {
    const cap=256*1024;
    const res=await fetcher(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(10000),headers:{Range:`bytes=0-${cap-1}`}});
    if(!res.ok||!res.body)throw Error('Не удалось прочитать заголовок аудиофайла.');
    if(res.status===206&&!/^bytes 0-\d+\/(\d+|\*)$/.test(res.headers.get('content-range')||'')){
      await res.body.cancel();throw Error('Неверный диапазон для проверки аудио.');
    }
    const reader=res.body.getReader(),parts=[];let size=0;
    try{
      while(size<cap){const r=await reader.read();if(r.done)break;const part=r.value.subarray(0,cap-size);parts.push(part);size+=part.length;}
    }finally{await reader.cancel();}
    const data=new Uint8Array(size);let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}
    return audioFormat(data);
  }
  function destination(raw) { try {const u=new URL(raw);return !u.username&&!u.password&&(u.protocol==='https:'||(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))&&!vkPage(raw);}catch{return false;} }
  function vkPage(raw) {try{const u=new URL(raw);return u.protocol==="https:"&&["vk.ru","www.vk.ru","m.vk.ru","vk.com","www.vk.com","m.vk.com"].includes(u.hostname);}catch{return false;}}
  function audioURL(raw) {
    try {const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return null;
      if(!["vkuseraudio.ru","vkuseraudio.net","vkuseraudio.com","useraudio.net","useraudio.com","vk-cdn.net"].some(h=>u.hostname===h||u.hostname.endsWith("."+h)))return null;
      if(!/\.(mp3|aac|m4a|ogg|flac|wav)$/i.test(u.pathname))return null;
      return u.href;
    }catch{return null;}
  }
  function coverURL(raw) {
    try {const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||u.hash)return null;
      if(!["vkuserphoto.ru","vkuserphoto.net","vkuserphoto.com","userapi.com","vk.me"].some(h=>u.hostname===h||u.hostname.endsWith("."+h)))return null;
      return u.href;
    }catch{return null;}
  }
  function streamURL(raw) {
    try {const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&
      /(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net|okcdn\.ru)$/.test(u.hostname)&&
      /\.(m3u8|mpd)$/i.test(u.pathname)?u.href:null;}catch{return null;}
  }
  function audioDiagnostic(raw) {
    if(typeof raw!=="string"||!raw)return "Адрес отсутствует в данных плеера.";
    try {
      const u=new URL(raw);
      if(["vk.ru","vk.com"].includes(u.hostname)&&u.pathname.endsWith('/audio_api_unavailable.mp3'))return 'Плеер вернул служебный адрес audio_api_unavailable.mp3, а не файл песни. Нажмите «Найти ссылки на аудио», переключите песню и повторите поиск.';
      if(u.protocol!=="https:")return "Неподдерживаемый протокол: "+u.protocol;
      const ext=/\.([a-z0-9]{1,8})$/i.exec(u.pathname)?.[1]||"нет";
      const info=`Домен: ${u.hostname}; расширение: ${ext}.`;
      if(u.username||u.password||u.port||u.hash)return info+" Фильтр отклонил адрес: учётные данные, порт или фрагмент.";
      if(!["vkuseraudio.ru","vkuseraudio.net","vkuseraudio.com","useraudio.net","useraudio.com","vk-cdn.net"].some(h=>u.hostname===h||u.hostname.endsWith("."+h)))return info+" Домен не входит в список поддерживаемых аудиосерверов.";
      if(!audioURL(raw))return info+" Формат файла не поддерживается фильтром.";
      return info+" Адрес принят фильтром; скачивание ещё не проверено.";
    }catch{return "Адрес плеера не является корректным абсолютным URL.";}
  }
  // Rank only URLs actually supplied by источника; never invent CDN sizes or signatures.
  function coverFields(candidates) {
    const choice=candidates.map(value=>{
      const url=coverURL(typeof value==='string'?value:value?.src);if(!url)return null;
      const sizes=String(value?.sizes||new URL(url).searchParams.get('size')||'');
      const pair=/(\d+)x(\d+)/.exec(sizes);
      const side=n=>Number.isFinite(Number(n))&&Number(n)>0&&Number(n)<=16000?Number(n):0;
      const width=side(value?.width)||side(pair?.[1]),height=side(value?.height)||side(pair?.[2])||width;
      return {url,width,height,area:width*height};
    }).filter(Boolean).sort((a,b)=>b.area-a.area)[0];
    return {cover:choice?.url||null,cover_width:choice?.width||0,cover_height:choice?.height||0};
  }
  function coverCandidate(t){return {src:t?.cover,width:t?.cover_width,height:t?.cover_height};}
  function bestCover(candidates){return coverFields(candidates).cover;}
  function clean(value, limit=200) {return typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").trim().slice(0,limit):"";}
  function track(raw) {
    const a=Array.isArray(raw)?{id:raw[0],owner_id:raw[1],url:raw[2],title:raw[3],artist:raw[4],duration:raw[5]}:raw;
    if(!a||!/^\d+$/.test(String(a.id))||! /^-?\d+$/.test(String(a.owner_id)))return null;
    const title=clean(a.title),artist=clean(a.artist);if(!title)return null;
    const url=audioURL(a.url),stream=streamURL(a.url),seconds=Number(a.duration);
    const covers=[a.cover];
    const thumb=a.album?.thumb;
    if(thumb&&typeof thumb==='object'){
      for(const [field,src] of Object.entries(thumb)){
        const size=/^photo_(\d+)$/.exec(field);
        if(size&&typeof src==='string')covers.push({src,width:Number(size[1]),height:Number(size[1])});
      }
      if(Array.isArray(thumb.sizes))covers.push(...thumb.sizes);
    }
    return {key:`${a.owner_id}_${a.id}`,title,artist,url,stream,duration:Number.isFinite(seconds)&&seconds>0?seconds:null,...coverFields(covers),reason:url?'':stream?'Поток будет собран автоматически при переносе или скачивании.':'Ссылка на аудио не получена. Включите трек в исходном сервисе и повторите сбор.',playlists:[]};
  }
  // Only explicit playlist routes count as identity. Never persist access keys.
  function playlistSource(value, title='') {
    if(!vkPage(value))return null;
    const u=new URL(value);
    const candidates=[u.pathname,u.searchParams.get('z')||'',u.hash.replace(/^#/, '')];
    for(const route of candidates){
      const match=/^(?:\/music\/playlist\/|\/audio_playlist|audio_playlist)(-?\d{1,20})_(\d{1,20})(?:_|[/?#]|$)/.exec(route);
      if(match)return {id:'vk:'+match[1]+'_'+match[2],title:clean(title,100)||'Плейлист '+match[1]+'_'+match[2]};
    }
    return null;
  }
  function merge(existing,incoming,label,source=null) {
    const original=new Map(existing.map(t=>[t.key,t])),map=new Map(original);
    const name=clean(label,100),sid=/^vk:-?\d{1,20}_\d{1,20}$/.test(source?.id)?source.id:null;
    const title=clean(source?.title,100)||name||sid;
    const positions=new Map();
    let next=Math.max(-1,...existing.map(t=>t.playlistOrder?.[name]??-1))+1;
    for(const t of incoming)if(!positions.has(t.key))positions.set(t.key,map.get(t.key)?.playlistOrder?.[name]??next++);
    for(const t of incoming){const old=map.get(t.key);const url=t.url||(t.stream?null:old?.url)||null,stream=t.stream||(t.url?null:old?.stream)||null;
      map.set(t.key,{...old,...t,...coverFields([coverCandidate(t),coverCandidate(old)]),url,stream,restored:!(url||stream),reason:url||stream?'':t.reason,
        playlists:[...new Set([...(old?.playlists||[]),...(!sid&&name?[name]:[])])].slice(0,20),
        playlistSources:{...(old?.playlistSources||{})},playlistOrder:{...(old?.playlistOrder||{})}});}
    if(sid){
      const prior=existing.filter(t=>t.playlistSources?.[sid]).sort((a,b)=>a.playlistSources[sid].position-b.playlistSources[sid].position).map(t=>t.key);
      const fresh=[...new Set(incoming.map(t=>t.key))],set=new Set(fresh);
      // Reconcile the observed sequence without interpreting an incomplete scan as deletion.
      const first=prior.findIndex(k=>set.has(k)),anchor=first<0?prior.length:first;
      const order=[...prior.slice(0,anchor).filter(k=>!set.has(k)),...fresh,...prior.slice(anchor).filter(k=>!set.has(k))];
      order.forEach((k,position)=>{const t=map.get(k);map.set(k,{...t,playlists:(t.playlists||[]).filter(n=>n!==title&&n!==original.get(k)?.playlistSources?.[sid]?.title),playlistSources:{...t.playlistSources,[sid]:{title,position}}});});
    }else if(name)for(const t of incoming){const value=map.get(t.key);value.playlistOrder={...value.playlistOrder,[name]:positions.get(t.key)};}
    if(map.size>5000)throw Error('Не более 5000 записей за один перенос. Очистите список после импорта.');
    return [...map.values()];
  }
  function playingTrack(snapshot,items) {
    if(!snapshot||snapshot.error)throw Error(snapshot?.error||"Плеер не ответил.");
    let result=snapshot.raw&&track(snapshot.raw);
    const raw=snapshot.raw;
    const id=Array.isArray(raw)?raw[0]:raw?.id;
    const owner=Array.isArray(raw)?raw[1]:raw?.owner_id;
    const key=/^\d+$/.test(String(id))&&/^-?\d+$/.test(String(owner))?`${owner}_${id}`:null;
    const rawURL=Array.isArray(raw)?raw[2]:raw?.url;
    if(!result){
      // Prefer stable identity even when the player omits display labels.
      const byID=key&&items.find(t=>t.key===key);
      if(byID)result={...byID,url:audioURL(rawURL)||byID.url};
      else {
        const title=clean(snapshot.title),artist=clean(snapshot.artist);
        if(key&&title)result=track({id,owner_id:owner,title,artist,url:rawURL});
        else {
          const matches=title&&artist?items.filter(t=>t.title===title&&t.artist===artist&&(!key||t.key===key)):[];
          if(matches.length!==1)throw Error("Не удалось определить запись плеера. Нажмите «Определить тип потока» и пришлите новый отчёт: он покажет формат полей без ссылок и токенов.");
          result={...matches[0],url:audioURL(rawURL)||matches[0].url};
        }
      }
    }
    const source=snapshot.url||rawURL;
    result.url=result.url||audioURL(snapshot.url);
    result.stream=result.stream||(key&&snapshot.source==='response-id'?streamURL(snapshot.url):null);
    Object.assign(result,coverFields([coverCandidate(snapshot),coverCandidate(result),coverCandidate(items.find(t=>t.key===result.key))]));
    if(!result.url&&!result.stream){
      if(typeof source==='string'&&source.startsWith('blob:'))throw Error("Плеер использует blob: — внутренний адрес браузера, а не ссылку на файл. Такой перенос пока не поддерживается.");
      if(typeof source==='string'&&/\.m3u8(?:[?#]|$)/i.test(source))throw Error("Плеер предоставил HLS-плейлист (.m3u8). Сборка его сегментов в аудиофайл пока не поддерживается.");
      throw Error(audioDiagnostic(source));
    }
    return {...result,reason:""};
  }
  return {MAX_BYTES,audioFormat,probeAudio,destination,vkPage,audioURL,streamURL,audioDiagnostic,coverURL,bestCover,coverFields,coverCandidate,clean,track,merge,playlistSource,playingTrack};
})();
