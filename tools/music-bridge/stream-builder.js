/* Shared by the extension download page and the service worker. No arbitrary URL proxy. */
globalThis.StreamBuilder=(()=>{
 const combine=chunks=>{const out=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;};
 const stopped=signal=>{if(signal?.aborted)throw new Error('Операция отменена.');};
 function wait(ms,signal){return new Promise((resolve,reject)=>{const abort=()=>{clearTimeout(timer);signal?.removeEventListener('abort',abort);reject(Error('Операция отменена.'));};const timer=setTimeout(()=>{signal?.removeEventListener('abort',abort);resolve();},ms);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});}
 async function bytes(source,range,cap,{signal,fetcher=fetch,onProgress=()=>{},delay=wait}={}){
  const url=StreamParser.url(source);if(!(cap>0))throw Error('Превышен лимит размера потока.');
  for(let attempt=0;attempt<3;attempt++){
   stopped(signal);const control=new AbortController(),abort=()=>control.abort();signal?.addEventListener('abort',abort,{once:true});
   const timer=setTimeout(abort,15000);let retry=false,pause=500*(attempt+1);
   try{
    const r=await fetcher(url,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:control.signal,headers:range?{Range:`bytes=${range[0]}-${range[1]}`}:{}});
    if(!r.ok){await r.body?.cancel();retry=r.status===429||[500,502,503,504].includes(r.status);pause=Math.min(3000,Math.max(pause,(Number(r.headers.get('retry-after'))||0)*1000));throw Error(`Источник потока ответил HTTP ${r.status}. Обновите ссылку в исходном сервисе.`);}
    if(range){const m=/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(r.headers.get('content-range')||'');
     if(r.status!==206||!m||+m[1]!==range[0]||+m[2]!==range[1]){await r.body?.cancel();throw Error('Источник не вернул запрошенный диапазон.');}
    }else if(r.status===206){const m=/^bytes 0-(\d+)\/(\d+)$/.exec(r.headers.get('content-range')||'');if(!m||+m[1]+1!==+m[2]){await r.body?.cancel();throw Error('Источник вернул только часть файла.');}}
    if(/text\/html|application\/json/i.test(r.headers.get('content-type')||'')){await r.body?.cancel();throw Error('Получена страница или ошибка вместо сегмента.');}
    const declared=Number(r.headers.get('content-length'));
    if(declared>cap){await r.body?.cancel();throw Error('Превышен лимит размера потока.');}
    if(!r.body)throw Error('Пустой ответ источника.');
    const reader=r.body.getReader(),chunks=[];let size=0;
    try{while(true){stopped(signal);const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>cap)throw Error('Превышен лимит размера потока.');chunks.push(value);}}
    finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
    if(!size||(range&&size!==range[1]-range[0]+1)||(!r.headers.get('content-encoding')&&declared>0&&declared!==size))throw Error('Сегмент получен не полностью.');
    return combine(chunks);
   }catch(e){
    stopped(signal);retry ||= e instanceof TypeError||control.signal.aborted;
    if(!retry||attempt===2)throw Error(e instanceof TypeError?'Не удалось загрузить сегмент после повторов.':control.signal.aborted?'Источник не ответил за отведённое время.':e.message);
    onProgress({stage:'retry',attempt:attempt+1});
   }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
   await delay(pause,signal);
  }
 }
 function mp4(data){
  const view=new DataView(data.buffer,data.byteOffset,data.byteLength);let count=0;
  const word=(at,end)=>{if(at+4>end)throw Error('Оборванные данные MP4.');return view.getUint32(at);};
  const long=(at,end)=>{const n=word(at,end)*4294967296+word(at+4,end);if(!Number.isSafeInteger(n))throw Error('Слишком большое значение MP4.');return n;};
  const ascii=at=>String.fromCharCode(...data.subarray(at,at+4));
  function boxes(start,end){const result=[];for(let at=start;at<end;){if(++count>50000||end-at<8)throw Error('Некорректная структура MP4.');let size=word(at,end),header=8;
    if(size===1){size=long(at+8,end);header=16;}if(size===0)size=end-at;
    if(size<header||at+size>end)throw Error('MP4 получен не полностью.');result.push({type:ascii(at+4),at:at+header,end:at+size});at+=size;
   }return result;}
  const children=b=>boxes(b.at,b.end),child=(b,type)=>children(b).find(x=>x.type===type);
  const roots=boxes(0,data.length),moov=roots.find(x=>x.type==='moov'),mdats=roots.filter(x=>x.type==='mdat');
  if(!roots.some(x=>x.type==='ftyp')||!moov||!mdats.some(x=>x.end>x.at))throw Error('В MP4 нет полной инициализации и аудиоданных.');
  const tracks=children(moov).filter(x=>x.type==='trak');
  if(tracks.length!==1)throw Error('Для автопереноса нужна одна аудиодорожка MP4.');
  const tkhd=child(tracks[0],'tkhd'),mdia=child(tracks[0],'mdia');if(!tkhd||!mdia)throw Error('В MP4 нет описания дорожки.');
  const mdhd=child(mdia,'mdhd'),hdlr=child(mdia,'hdlr');if(!mdhd||!hdlr||hdlr.at+12>hdlr.end||ascii(hdlr.at+8)!=='soun')throw Error('MP4 не является отдельной аудиодорожкой.');
  const trackID=word(tkhd.at+(data[tkhd.at]===1?20:12),tkhd.end),scale=word(mdhd.at+(data[mdhd.at]===1?20:12),mdhd.end);
  if(!scale)throw Error('Некорректная шкала времени MP4.');
  const mvex=child(moov,'mvex'),trex=mvex&&children(mvex).find(x=>x.type==='trex'&&word(x.at+4,x.end)===trackID);
  const defaultDuration=trex?word(trex.at+12,trex.end):0,defaultSize=trex?word(trex.at+16,trex.end):0;
  const fragments=roots.filter(x=>x.type==='moof');let start=null,end=null,totalBytes=0,totalSamples=0;
  for(const fragment of fragments){
   const trafs=children(fragment).filter(x=>x.type==='traf');if(trafs.length!==1)throw Error('Неоднозначные фрагменты MP4.');
   const traf=trafs[0],tfhd=child(traf,'tfhd'),tfdt=child(traf,'tfdt');if(!tfhd||!tfdt||word(tfhd.at+4,tfhd.end)!==trackID)throw Error('Фрагмент MP4 не относится к аудиодорожке.');
   const flags=word(tfhd.at,tfhd.end)&0xffffff;let at=tfhd.at+8,duration=defaultDuration,size=defaultSize;
   if(flags&1)at+=8;if(flags&2)at+=4;if(flags&8){duration=word(at,tfhd.end);at+=4;}if(flags&16)size=word(at,tfhd.end);
   const time=data[tfdt.at]===1?long(tfdt.at+4,tfdt.end):word(tfdt.at+4,tfdt.end);
   if(end!==null&&time!==end)throw Error('Пропуск или повтор фрагментов MP4.');if(start===null)start=time;end=time;
   const runs=children(traf).filter(x=>x.type==='trun');if(!runs.length)throw Error('Нет аудиосэмплов MP4.');
   for(const run of runs){const f=word(run.at,run.end)&0xffffff,n=word(run.at+4,run.end);totalSamples+=n;if(totalSamples>2000000)throw Error('Слишком много аудиосэмплов MP4.');let pos=run.at+8;if(f&1)pos+=4;if(f&4)pos+=4;
    for(let i=0;i<n;i++){let d=duration,s=size;if(f&256){d=word(pos,run.end);pos+=4;}if(f&512){s=word(pos,run.end);pos+=4;}if(f&1024)pos+=4;if(f&2048)pos+=4;
     if(!d||!s||pos>run.end)throw Error('Неполные аудиосэмплы MP4.');end+=d;totalBytes+=s;
    }
   }
  }
  if(fragments.length){if(totalBytes>mdats.reduce((n,b)=>n+b.end-b.at,0)||end<=start)throw Error('Аудиоданные MP4 получены не полностью.');return (end-start)/scale;}
  const duration=data[mdhd.at]===1?long(mdhd.at+24,mdhd.end):word(mdhd.at+16,mdhd.end);if(!duration)throw Error('Не определена длительность MP4.');return duration/scale;
 }
 async function build(source,{signal,fetcher=fetch,onProgress=()=>{},parseDash=(text,url)=>StreamParser.dash(text,url),expectedDuration,delay}={}){
  let url=StreamParser.url(source),plan;const visited=new Set();
  const options={signal,fetcher,onProgress,delay};
  for(let i=0;i<5;i++){
   stopped(signal);if(visited.has(url))throw Error('Циклический манифест.');visited.add(url);onProgress({stage:'manifest'});
   const text=new TextDecoder().decode(await bytes(url,null,2*1024*1024,options));
   plan=text.trim().startsWith('#EXTM3U')?StreamParser.hls(text,url):await parseDash(text,url);
   if(!plan?.child)break;url=StreamParser.url(plan.child,url);plan=null;
  }
  if(!plan||!Array.isArray(plan.parts)||!plan.parts.length||plan.parts.length>2000)throw Error('Не удалось получить ограниченный список сегментов.');
  const chunks=[];let size=0;
  for(let i=0;i<plan.parts.length;i++){
   stopped(signal);const part=plan.parts[i],range=part.range?StreamParser.range(part.range.join('-')):null;
   onProgress({stage:'segment',part:i+1,total:plan.parts.length,bytes:size});
   const data=await bytes(part.url,range,StreamParser.limit-size,options);chunks.push(data);size+=data.length;
  }
  stopped(signal);const data=combine(chunks);let format;
  if(plan.format==='m4a'){format={ext:'m4a',mime:'audio/mp4',duration:mp4(data)};}
  else{
   if(data[0]===0x47&&data[188]===0x47)throw Error('Этот HLS использует MPEG-TS. Автоматический перенос такого контейнера пока не поддерживается; используйте ручной сборщик.');
   format=SocialnetVK.audioFormat(data,true);if(format.ext!=='aac')throw Error('HLS не содержит поддерживаемые AAC-кадры.');
  }
  const duration=format.duration||plan.duration;
  if(expectedDuration>0&&duration>0&&Math.abs(expectedDuration-duration)>Math.max(0.15,Math.min(3,expectedDuration*0.02)))throw Error('Длительность собранного потока не совпадает с треком.');
  onProgress({stage:'ready',bytes:size});return {data,...format};
 }
 return {bytes,build,mp4};
})();
