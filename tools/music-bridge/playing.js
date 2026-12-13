// Runs on explicit popup action in the page world. No network interception.
(() => {
  // Audio created with new Audio() need not be attached to the document.
  // Observe actual play calls, not network arrival order (which includes preload).
  const stateKey=Symbol.for('socialnet.audio-elements.v1');
  let observed=window[stateKey];
  if(!observed && typeof HTMLMediaElement!=='undefined'){
    observed={elements:new Set()};window[stateKey]=observed;
    const original=HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play=function(...args){
      if(this.tagName==='AUDIO'){
        observed.elements.delete(this);observed.elements.add(this);
        if(observed.elements.size>24)observed.elements.delete(observed.elements.values().next().value);
      }
      return Reflect.apply(original,this,args);
    };
  }
  let current,player;
  try { player=window.getAudioPlayer?.();current=player?.getCurrentAudio?.(); } catch {}
  if(current&&!Array.isArray(current)&&typeof current==='object')current=[current.id,current.owner_id,current.url,current.title,current.artist,current.duration];
  const metadata=navigator.mediaSession?.metadata;
  const artworkEntry=[...(metadata?.artwork||[])].sort((a,b)=>{
    const area=x=>{const size=/(\d+)x(\d+)/.exec(x.sizes||'');return size?Number(size[1])*Number(size[2]):0};return area(b)-area(a);
  })[0];
  const artwork=artworkEntry?.src,coverSize=/(\d+)x(\d+)/.exec(artworkEntry?.sizes||'');
  const coverWidth=Number(coverSize?.[1])||0,coverHeight=Number(coverSize?.[2])||0;
  const elements=new Set([...document.querySelectorAll('audio'),...(observed?.elements||[])]);
  // Inspect only data properties of the player, never invoke arbitrary getters.
  if(typeof HTMLMediaElement!=='undefined'&&player){
    const queue=[[player,0]],seen=new Set();
    while(queue.length&&seen.size<100){
      const [value,depth]=queue.shift();
      if(!value||typeof value!=='object'||seen.has(value))continue;seen.add(value);
      if(value instanceof HTMLMediaElement){if(value.tagName==='AUDIO')elements.add(value);continue;}
      if(depth>=3||value===window||value===document)continue;
      try{for(const d of Object.values(Object.getOwnPropertyDescriptors(value)).slice(0,100)){
        if('value' in d&&d.value&&typeof d.value==='object')queue.push([d.value,depth+1]);
      }}catch{}
    }
  }
  const players=[...elements].filter(a=>!a.paused&&!a.ended&&a.readyState>=2&&a.currentSrc&&!a.mediaKeys);
  const provenance=window[Symbol.for('socialnet.provenance.v1')];
  for(const a of elements)provenance?.watch?.(a);
  if(Array.isArray(current)) {
    // A raw record can contain an unresolved URL. Associate a DOM source only
    // when the media-session labels identify this same record unambiguously.
    const normalize=value=>String(value||'').replace(/&#(x[0-9a-f]+|\d+);/gi,(_,n)=>{
      const code=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);
      return code>0&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):'�';
    }).replace(/&(amp|quot|apos|lt|gt|nbsp);/g,(_,name)=>({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '})[name]).normalize('NFC').replace(/\s+/g,' ').trim();
    const same=metadata&&normalize(metadata.title)===normalize(current[3])&&normalize(metadata.artist)===normalize(current[4]);
    // Do not serialize source's full mutable record (nested objects / custom toJSON).
    // Copy only the scalar fields consumed by the extension across the boundary.
    const text=value=>typeof value==='string'?value:'';
    const identity=value=>typeof value==='number'||typeof value==='string'?String(value):'';
    const raw={id:identity(current[0]),owner_id:identity(current[1]),url:text(current[2]),title:text(current[3]),artist:text(current[4]),duration:Number.isFinite(Number(current[5]))&&Number(current[5])>0?Number(current[5]):null};
    let url=same&&players.length===1?players[0].currentSrc:null;
    let reason='';
    const key=`${raw.owner_id}_${raw.id}`;
    const linked=provenance?.records.get(key);
    const attempt=provenance?.expected;
    if(url&&attempt?.key===key&&attempt.prior!==key&&attempt.sources.has(url)){
      url=null;reason='Источник предыдущей песни ещё не сменился.';
    }
    let source='active-audio';
    if(url?.startsWith('blob:')){
      url=provenance?.blobs.get(url)||null;
      if(!url)reason='Источник blob: найден, но исходный запрос не установлен.';
      else source='response-blob';
    }
    if(!url&&linked&&Date.now()-linked.time<120000){url=linked.url;source='response-id';reason='';}
    if(!url&&!reason){
      if(players.length>1)reason='Несколько активных аудиоисточников: соответствие неоднозначно.';
      else if(players.length===1&&!same)reason='Название или исполнитель MediaSession ещё не совпадают с записью.';
    }
    if(url&&observed){
      // Metadata can advance before the old media source stops playing.
      // Never reassign an observed source to a different ID merely on labels.
      observed.bindings ||= new Map();
      const key=`${raw.owner_id}_${raw.id}`,previous=observed.bindings.get(url);
      if(previous&&previous!==key){
        url=null;reason='Источник уже наблюдался у другой записи. Ожидаем источник текущего трека.';
      }else{
        observed.bindings.set(url,key);
        if(observed.bindings.size>1000)observed.bindings.delete(observed.bindings.keys().next().value);
      }
    }
    const duration=players.length===1&&same&&Number.isFinite(players[0].duration)?players[0].duration:null;
    const expectedDuration=Number(current[5])>0?Number(current[5]):linked?.duration||null;
    if(url&&duration&&expectedDuration&&Math.abs(duration-expectedDuration)>Math.max(3,expectedDuration*0.02)){
      url=null;raw.url='';reason='Длительность активного аудио не совпадает с записью.';
    }
    return {raw,title:text(metadata?.title),artist:text(metadata?.artist),cover:same?text(artwork):'',cover_width:same?coverWidth:0,cover_height:same?coverHeight:0,url,reason,source,duration,expectedDuration,online:navigator.onLine!==false};
  }
  if(!metadata||players.length!==1)return {error:'Не удалось прочитать текущий трек. Запустите его воспроизведение и повторите. Этот плеер может не предоставлять прямую ссылку.'};
  return {title:metadata.title,artist:metadata.artist,url:players[0].currentSrc,cover:artwork,cover_width:coverWidth,cover_height:coverHeight};
})();
