globalThis.StreamParser=(()=>{
  const limit=50*1024*1024;
  function url(raw,base){const u=new URL(raw,base);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash||!/(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net|okcdn\.ru)$/.test(u.hostname))throw Error('Манифест ссылается на неподдерживаемый сервер.');return u.href;}
  function range(raw){if(!raw)return null;const m=/^(\d+)-(\d+)$/.exec(raw);if(!m)throw Error('Некорректный диапазон сегмента.');const a=Number(m[1]),b=Number(m[2]);if(!Number.isSafeInteger(b)||a>b||b-a+1>limit)throw Error('Некорректный диапазон сегмента.');return [a,b];}
  function attrs(line){const result={};for(const m of line.matchAll(/([\w-]+)=("[^"]*"|[^,]*)/g))result[m[1]]=m[2].replace(/^"|"$/g,'');return result;}
  function hls(text,base){
    const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(x=>x.trim());
    if(lines[0]!=='#EXTM3U')throw Error('Ответ не является HLS-манифестом.');
    if(lines.some(x=>/^#EXT-X-(SESSION-)?KEY:/.test(x)&&attrs(x).METHOD!=='NONE'))throw Error('Зашифрованный HLS не поддерживается.');
    const audio=lines.filter(x=>x.startsWith('#EXT-X-MEDIA:')).map(attrs).filter(x=>x.TYPE==='AUDIO'&&x.URI);
    if(audio.length){const a=audio.find(x=>x.DEFAULT==='YES')||audio[0];return {child:url(a.URI,base)};}
    const variants=[];for(let i=0;i<lines.length;i++)if(lines[i].startsWith('#EXT-X-STREAM-INF:')){
      const a=attrs(lines[i]);if(/^(mp4a|ac-3|ec-3)/.test(a.CODECS||'')&&!/(avc|hev|hvc|vp0|av01)/.test(a.CODECS))variants.push({uri:lines[i+1],rate:Number(a.BANDWIDTH)||0});
    }
    if(variants.length)return {child:url(variants.sort((a,b)=>b.rate-a.rate)[0].uri,base)};
    if(lines.some(x=>x.startsWith('#EXT-X-STREAM-INF:')))throw Error('В HLS не найдена отдельная аудиодорожка.');
    if(!lines.includes('#EXT-X-ENDLIST'))throw Error('Прямой эфир или незавершённый HLS не поддерживается.');
    if(lines.some(x=>x==='#EXT-X-DISCONTINUITY'||x.startsWith('#EXT-X-GAP')))throw Error('Разрыв или пропуск сегментов HLS: сборка остановлена.');
    const parts=[];let pending=null,lastURL=null,lastEnd=null,map=null;
    function byteRange(value,source){const m=/^(\d+)(?:@(\d+))?$/.exec(value||'');if(!m)throw Error('Некорректный EXT-X-BYTERANGE.');const start=m[2]!==undefined?Number(m[2]):source===lastURL&&lastEnd!==null?lastEnd+1:NaN;const end=start+Number(m[1])-1;const r=range(`${start}-${end}`);if(!r)throw Error('Диапазон HLS не имеет начального смещения.');lastURL=source;lastEnd=end;return r;}
    for(const line of lines){
      if(line.startsWith('#EXT-X-MAP:')){const a=attrs(line);if(!a.URI||(!map&&parts.length))throw Error('Invalid or late HLS initialization');const source=url(a.URI,base);const next={url:source,range:a.BYTERANGE?byteRange(a.BYTERANGE,source):null};if(map&&JSON.stringify(map)!==JSON.stringify(next))throw Error('Смена инициализации HLS не поддерживается.');if(!map){map=next;parts.push(next);}continue;}
      if(line.startsWith('#EXT-X-BYTERANGE:')){pending=line.slice(line.indexOf(':')+1);continue;}
      if(!line||line.startsWith('#'))continue;
      const source=url(line,base);parts.push({url:source,range:pending?byteRange(pending,source):null});if(!pending){lastURL=null;lastEnd=null;}pending=null;
    }
    if(!parts.length||(map&&parts.length===1)||parts.length>2000||pending)throw Error('Некорректный список сегментов HLS.');
    const duration=lines.filter(x=>x.startsWith('#EXTINF:')).reduce((sum,x)=>sum+Number(x.slice(8).split(',')[0]),0);
    return {parts,format:map?'m4a':'detect',duration:Number.isFinite(duration)?duration:null};
  }
  function dash(text,base){
    if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Внешние XML-сущности не поддерживаются.');
    const doc=new DOMParser().parseFromString(text,'application/xml');
    if(doc.getElementsByTagName('parsererror').length||doc.documentElement.localName!=='MPD')throw Error('Некорректный DASH XML.');
    const all=(n,name)=>[...n.getElementsByTagNameNS('*',name)];
    const direct=(n,name)=>[...n.children].find(x=>x.localName===name);
    if(doc.documentElement.getAttribute('type')==='dynamic'||all(doc,'Period').length!==1)throw Error('Поддерживается статический DASH с одним периодом.');
    if(all(doc,'ContentProtection').length)throw Error('DASH содержит описание защиты. Сборка не поддерживается.');
    const choices=all(doc,'Representation').filter(r=>{const a=r.parentElement;return (r.getAttribute('mimeType')||a.getAttribute('mimeType'))==='audio/mp4';});
    choices.sort((a,b)=>Number(b.getAttribute('bandwidth'))-Number(a.getAttribute('bandwidth')));
    const rep=choices[0];if(!rep)throw Error('В DASH нет поддерживаемой аудиодорожки.');
    const chain=[];for(let n=rep;n?.nodeType===1;n=n.parentElement)chain.unshift(n);
    let source=base,segmentBase=null,segmentList=null,template=null,timeline=null;
    for(const n of chain){const b=direct(n,'BaseURL');if(b)source=url(b.textContent.trim(),source);const t=direct(n,'SegmentTemplate');if(t){template={...template,...Object.fromEntries([...t.attributes].map(a=>[a.name,a.value]))};timeline=direct(t,'SegmentTimeline')||timeline;}segmentBase=direct(n,'SegmentBase')||segmentBase;segmentList=direct(n,'SegmentList')||segmentList;}
    const seconds=value=>{const m=/^P(?:(\d+(?:\.\d+)?)D)?T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(value||'');return m?Number(m[1]||0)*86400+Number(m[2]||0)*3600+Number(m[3]||0)*60+Number(m[4]||0):0;};
    const duration=seconds(all(doc,'Period')[0].getAttribute('duration'))||seconds(doc.documentElement.getAttribute('mediaPresentationDuration'));
    if(template&&!segmentList){
      const scale=Number(template.timescale||1),start=Number(template.startNumber||1),offset=Number(template.presentationTimeOffset||0);
      if(!Number.isSafeInteger(scale)||scale<=0||!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(offset)||offset<0||!template.media||!template.initialization)throw Error('Некорректный DASH SegmentTemplate.');
      function expand(pattern,number,time){
        const escaped=pattern.replace(/\$\$/g,'\u0000');
        const out=escaped.replace(/\$(RepresentationID|Bandwidth|Number|Time)(?:%0(\d{1,2})d)?\$/g,(_,name,width)=>{
          const value={RepresentationID:rep.getAttribute('id'),Bandwidth:rep.getAttribute('bandwidth'),Number:number,Time:time}[name];
          if(value===null||value===undefined||width&&Number(width)>20)throw Error('Неизвестный параметр шаблона DASH.');return String(value).padStart(Number(width)||0,'0');
        });
        if(out.includes('$'))throw Error('Неподдерживаемый параметр шаблона DASH.');return url(out.replace(/\u0000/g,'$'),source);
      }
      const parts=[{url:expand(template.initialization,start,0),range:null}];let number=start,time=0;
      const append=t=>{if(parts.length>=2000||!Number.isSafeInteger(t)||t<0)throw Error('Слишком много сегментов или некорректное время DASH.');parts.push({url:expand(template.media,number++,t),range:null});};
      if(timeline){
        const entries=[...timeline.children].filter(n=>n.localName==='S');
        for(let i=0;i<entries.length;i++){
          const e=entries[i],d=Number(e.getAttribute('d')),explicit=e.getAttribute('t'),r=Number(e.getAttribute('r')||0);
          if(explicit!==null){const t=Number(explicit);if(i&&t!==time)throw Error('Разрыв временной шкалы DASH.');time=t;}
          if(!Number.isSafeInteger(d)||d<=0||!Number.isSafeInteger(r)||r< -1)throw Error('Некорректная временная шкала DASH.');
          const next=entries[i+1]?.getAttribute('t'),end=next!==null&&next!==undefined?Number(next):duration>0?offset+duration*scale:NaN;
          const count=r===-1?Math.ceil((end-time)/d):r+1;
          if(!Number.isSafeInteger(count)||count<1||count>1999)throw Error('Неограниченный список сегментов DASH.');
          for(let j=0;j<count;j++){append(time);time+=d;}
        }
      }else{
        const d=Number(template.duration),count=Math.ceil(duration*scale/d);
        if(!Number.isSafeInteger(d)||d<=0||!Number.isSafeInteger(count)||count<1||count>1999)throw Error('Для DASH нужна конечная длительность.');
        for(let i=0;i<count;i++)append(i*d);
      }
      if(parts.length<2)throw Error('В DASH нет сегментов.');return {parts,format:'m4a',duration};
    }
    if(segmentList){const parts=[];const init=direct(segmentList,'Initialization');if(!init)throw Error('DASH SegmentList без инициализации.');parts.push({url:url(init.getAttribute('sourceURL')||source,source),range:range(init.getAttribute('range'))});for(const s of all(segmentList,'SegmentURL'))parts.push({url:url(s.getAttribute('media')||source,source),range:range(s.getAttribute('mediaRange'))});if(parts.length<2||parts.length>2000)throw Error('Некорректный SegmentList.');return {parts,format:'m4a'};}
    if(segmentBase&&source!==base)return {parts:[{url:url(source,base),range:null}],format:'m4a'};
    throw Error('Структура DASH не поддерживается.');
  }
  return {url,range,hls,dash,limit};
})();
