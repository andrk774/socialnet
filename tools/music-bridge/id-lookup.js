/* Lookup one exact source audio identity. API credentials are supplied explicitly, never discovered. */
globalThis.VKTrackLookup=(()=>{
  const API='https://api.vk.com/method/audio.getById',VERSION='5.199';
  function identity(value){
    if(typeof value!=='string'||value.length>2048)throw Error('Введите полный ID: владелец_трек, например -123_456.');
    let text=value.trim();
    if(/^https:\/\//i.test(text)){
      let u;try{u=new URL(text);}catch{throw Error('Некорректная ссылка источника.');}
      if(!SocialnetVK.vkPage(u.href)||u.username||u.password||u.port)throw Error('Нужна ссылка на трек в исходном сервисе.');
      text=u.pathname.replace(/^\//,'').replace(/\/$/,'');
    }
    const m=/^(?:audio)?(-?[1-9]\d{0,18})_([1-9]\d{0,18})$/.exec(text);
    if(!m)throw Error('Нужен полный ID: владелец_трек. Одного номера трека недостаточно.');
    return `${m[1]}_${m[2]}`;
  }
  function streamURL(value){
    try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&
      /(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net|okcdn\.ru)$/.test(u.hostname)&&
      /\.(m3u8|mpd)$/i.test(u.pathname)?u.href:null;}catch{return null;}
  }
  function record(raw,key){
    if(!raw||typeof raw!=='object')throw Error('источника не вернул сведения о треке.');
    const a=Array.isArray(raw)?{id:raw[0],owner_id:raw[1],url:raw[2],title:raw[3],artist:raw[4],duration:raw[5]}:raw;
    for(const field of ['id','owner_id'])if(typeof a[field]==='number'&&!Number.isSafeInteger(a[field]))throw Error('Сервис вернул некорректный ID.');
    if(identity(`${a.owner_id}_${a.id}`)!==identity(key))throw Error('Ответ источника относится к другому треку. Результат отклонён.');
    const track=SocialnetVK.track(a);if(!track)throw Error('В ответе нет названия или корректного ID трека.');
    const covers=[{src:a.cover,width:a.cover_width,height:a.cover_height}];
    for(const thumb of [a.album?.thumb,a.thumb])if(thumb&&typeof thumb==='object'){
      for(const [name,url] of Object.entries(thumb).slice(0,40)){
        const size=/^photo_(\d+)(?:_(\d+))?$/.exec(name);
        if(size&&typeof url==='string')covers.push({src:url,width:Number(size[1]),height:Number(size[2]||size[1])});
      }
    }
    Object.assign(track,SocialnetVK.coverFields(covers));
    const stream=streamURL(a.url);
    return {track,stream,reason:track.url?'':stream?'Поток HLS / DASH будет собран автоматически при переносе или скачивании.':
      'Сведения о треке найдены, но доступная аудиоссылка не выдана. Откройте трек в исходном сервисе и повторите поиск.'};
  }
  function apiResult(json,key){
    if(json?.error){
      const code=Number(json.error.error_code);
      const message=code===5?'источника отклонил токен. Проверьте его срок действия.':code===6?'источника ограничил частоту запросов. Попробуйте позже.':
        [7,15,20,21,27,28,200].includes(code)?'источника не разрешил этому приложению доступ к audio.getById. Используйте поиск в открытом источника.':
        code===14?'источника требует проверку. Откройте источник и выполните её самостоятельно.':
        code===100?'источника не принял ID или параметры запроса.':`Сервис вернул ошибку API${Number.isSafeInteger(code)?` ${code}`:''}.`;
      throw Error(message); // Never echo error_msg/request_params, which may contain credentials.
    }
    const rows=Array.isArray(json?.response)?json.response:json?.response?.items;
    if(!Array.isArray(rows)||rows.length>100)throw Error('Неожиданный формат ответа источника.');
    const matches=rows.filter(a=>{
      try{return identity(`${a?.owner_id}_${a?.id}`)===key;}catch{return false;}
    });
    if(matches.length!==1)throw Error(matches.length?'Сервис вернул неоднозначный результат.':rows.length?'Ответ источника не содержит запрошенный ID.':'Трек не найден или недоступен этому аккаунту.');
    return record(matches[0],key);
  }
  async function request(input,token,{signal,fetcher=fetch}={}){
    const key=identity(input);
    if(typeof token!=='string'||token.length<10||token.length>4096||/\s|[<>:\/]/.test(token))throw Error('Введите токен доступа источника, а не пароль или ссылку.');
    const controller=new AbortController(),abort=()=>controller.abort();
    if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});
    const timer=setTimeout(abort,15000);
    try{
      if(controller.signal.aborted)throw Error('Поиск отменён.');
      const res=await fetcher(API,{method:'POST',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store',
        headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({audios:key,access_token:token,v:VERSION}),signal:controller.signal});
      if(!res.ok){await res.body?.cancel();throw Error(res.status===429?'источника ограничил частоту запросов. Попробуйте позже.':`Запрос источника завершился с HTTP ${res.status}.`);}
      const cap=1024*1024;
      if(Number(res.headers.get('content-length'))>cap){await res.body?.cancel();throw Error('Ответ источника слишком большой.');}
      const reader=res.body?.getReader();if(!reader)throw Error('Сервис вернул пустой ответ.');
      const chunks=[];let size=0;
      try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>cap)throw Error('Ответ источника слишком большой.');chunks.push(value);}}
      finally{await reader.cancel();reader.releaseLock();}
      const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
      let json;try{json=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Error('Сервис вернул ответ, который не удалось прочитать.');}
      return apiResult(json,key);
    }catch(e){
      if(signal?.aborted)throw Error('Поиск отменён.');
      if(controller.signal.aborted)throw Error('источника не ответил за 15 секунд. Повторите поиск.');
      if(e instanceof TypeError)throw Error('Не удалось связаться с внешней платформой. Проверьте соединение.');
      throw e;
    }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);token='';}
  }
  // Self-contained: Chrome serializes this function into the page's MAIN world.
  // Only exact records are returned; no cookies, tokens or arbitrary player URL.
  function pageRecord(key){
    const host=new URL(location.href);
    if(host.protocol!=='https:'||!['vk.ru','www.vk.ru','m.vk.ru','vk.com','www.vk.com','m.vk.com'].includes(host.hostname))return null;
    const candidates=[];
    function add(raw,element){
      if(!raw||typeof raw!=='object')return;
      const a=Array.isArray(raw)?{id:raw[0],owner_id:raw[1],url:raw[2],title:raw[3],artist:raw[4],duration:raw[5]}:raw;
      if(`${a.owner_id}_${a.id}`!==key)return;
      const text=value=>typeof value==='string'?value.slice(0,8192):'';
      const out={id:String(a.id),owner_id:String(a.owner_id),url:text(a.url),title:text(a.title),artist:text(a.artist),duration:Number(a.duration)||null};
      if(element){
        out.title=text(element.querySelector('.audio_row__title_inner, .audio_row__title, .ai_title, a[href^="/audio"]')?.textContent)||out.title;
        out.artist=text(element.querySelector('.audio_row__performers, .ai_artist')?.textContent)||out.artist;
        const img=element.querySelector('img');if(img){out.cover=text(img.currentSrc||img.src);out.cover_width=img.naturalWidth;out.cover_height=img.naturalHeight;}
      }
      const linked=window[Symbol.for('socialnet.provenance.v1')]?.records?.get(key);
      if(linked&&Date.now()-linked.time>=0&&Date.now()-linked.time<120000&&typeof linked.url==='string')out.url=linked.url;
      if(out.title)candidates.push(out);
    }
    try{add(window.getAudioPlayer?.().getCurrentAudio?.());}catch{}
    for(const row of [...document.querySelectorAll('[data-audio], [data-audio-id][data-testentitytag="audio"]')].slice(0,5000)){
      try{
        const data=row.getAttribute('data-audio');if(data&&data.length<65536)add(JSON.parse(data),row);
        else if(row.getAttribute('data-audio-id')===key){
          const [owner_id,id]=key.split('_'),title=row.querySelector('a[href^="/audio"]')?.textContent;
          const artist=[...row.querySelectorAll('a[href^="/artist/"]')].map(a=>a.textContent).join(', ');
          const source=row.querySelector('audio[src], audio source[src], a[download][href]');
          add({owner_id,id,title,artist,url:source?.getAttribute('src')||source?.getAttribute('href')},row);
        }
      }catch{}
    }
    return candidates.sort((a,b)=>Number(/^https:\/\//.test(b.url)&&!b.url.includes('audio_api_unavailable'))-Number(/^https:\/\//.test(a.url)&&!a.url.includes('audio_api_unavailable')))[0]||null;
  }
  return {identity,record,apiResult,request,streamURL,pageRecord};
})();
