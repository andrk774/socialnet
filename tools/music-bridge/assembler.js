const $=id=>document.getElementById(id);
let items=[],controller=null,downloadURL=null;
let localBusy=false;
function busy(on){for(const id of ['build','refresh','streams','local-file','check-file'])$(id).disabled=on;}
function combine(chunks){const result=new Uint8Array(chunks.reduce((n,c)=>n+c.length,0));let at=0;for(const c of chunks){result.set(c,at);at+=c.length;}return result;}
function output(blob,filename,format){
  downloadURL=URL.createObjectURL(blob);$('save').href=downloadURL;$('save').download=filename;$('save').hidden=false;
  $('save').textContent=`Сохранить ${format.toUpperCase()} (${(blob.size/1048576).toFixed(1)} МиБ)`;
  $('preview').src=downloadURL;$('preview').hidden=false;
}
async function refresh(){
  clearOutput();
  const r=await chrome.runtime.sendMessage({op:'streamManifests'});if(r.error)throw Error(r.error);
  items=(r.items||[]).reverse();$('streams').replaceChildren();
  for(let i=0;i<items.length;i++){const o=document.createElement('option');o.value=i;o.textContent=`${i+1}. ${items[i].mime} — ${items[i].domain} — ${new Date(items[i].time).toLocaleTimeString()}`;$('streams').append(o);}
  $('status').textContent=items.length?'Выберите поток. Новые запросы показаны первыми; это не гарантирует соответствие текущей песне.':'Манифестов нет. Включите поиск в расширении на вкладке источника, переключите трек и обновите список.';
}
function clearOutput(){
  $('preview').pause();$('preview').removeAttribute('src');$('preview').load();$('preview').hidden=true;
  $('save').hidden=true;$('save').removeAttribute('href');$('save').removeAttribute('download');$('save').textContent='';if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL=null;
}
async function bytes(source,range,cap,signal){
  const res=await fetch(StreamParser.url(source),{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal,headers:range?{Range:`bytes=${range[0]}-${range[1]}`}:{}});
  if(!res.ok)throw Error(`Сервер отказал: HTTP ${res.status}. Повторно запустите трек и обновите манифест.`);
  if(range){
    const m=/^bytes (\d+)-(\d+)\/(\d+|\*)$/.exec(res.headers.get('content-range')||'');
    if(res.status!==206||!m||Number(m[1])!==range[0]||Number(m[2])!==range[1]){await res.body?.cancel();throw Error('Сервер не вернул запрошенный диапазон. Склейка остановлена.');}
  }else if(res.status===206){
    const m=/^bytes 0-(\d+)\/(\d+)$/.exec(res.headers.get('content-range')||'');
    if(!m||Number(m[1])+1!==Number(m[2])){await res.body?.cancel();throw Error('Вместо полного файла получен только фрагмент.');}
  }
  const mime=(res.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(/text\/html|application\/json/.test(mime)){await res.body?.cancel();throw Error('Сервер вернул страницу или ошибку вместо медиа.');}
  if(Number(res.headers.get('content-length'))>cap){await res.body?.cancel();throw Error('Превышен лимит размера.');}
  if(!res.body)throw Error('Пустой ответ.');
  const reader=res.body.getReader(),chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>cap){await reader.cancel();throw Error('Превышен лимит размера.');}chunks.push(value);}
  const declared=Number(res.headers.get('content-length'));
  if(!size||(range&&size!==range[1]-range[0]+1)||(!res.headers.get('content-encoding')&&declared>0&&size!==declared))throw Error('Файл или диапазон получен не полностью.');
  const out=new Uint8Array(size);let at=0;for(const c of chunks){out.set(c,at);at+=c.length;}return out;
}
async function plan(item,signal){
  let source=item.url;
  const visited=new Set();
  for(let depth=0;depth<5;depth++){
    if(visited.has(source))throw Error('Циклический манифест.');visited.add(source);
    const text=new TextDecoder().decode(await bytes(source,null,2*1024*1024,signal));
    const parsed=text.trim().startsWith('#EXTM3U')?StreamParser.hls(text,source):StreamParser.dash(text,source);
    if(!parsed.child)return parsed;source=parsed.child;
  }throw Error('Слишком много вложенных плейлистов.');
}
$('refresh').onclick=()=>refresh().catch(()=>{$('status').textContent='Не удалось получить список потоков.';});
$('cancel').onclick=()=>controller?.abort();
$('streams').onchange=clearOutput;
$('local-file').onchange=clearOutput;
$('check-file').onclick=async()=>{
  if(controller||localBusy)return;
  const file=$('local-file').files?.[0];if(!file){$('status').textContent='Выберите аудиофайл.';return;}
  clearOutput();localBusy=true;busy(true);
  try{
    if(file.size>SocialnetVK.MAX_BYTES)throw Error('Файл больше 50 МиБ.');
    const data=new Uint8Array(await file.arrayBuffer()),info=SocialnetVK.audioFormat(data,true);
    const name=file.name.replace(/\.[^.]*$/,'').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100)||'audio';
    output(new Blob([data],{type:info.mime}),`${name}.${info.ext}`,info.ext);
    const details=info.duration?` · ${info.duration.toFixed(2)} с · ${info.sampleRate} Гц`:'';
    $('status').textContent=`Определён ${info.codec}${details}. Сохранение копии не меняет качество звука. Проверьте воспроизведение; исходный файл не изменён.`;
  }catch(e){$('status').textContent=e.message||'Не удалось прочитать файл.';}
  finally{localBusy=false;busy(false);}
};
$('build').onclick=async()=>{
  if(controller||localBusy)return;
  const item=items[Number($('streams').value)];if(!item){$('status').textContent='Сначала найдите поток.';return;}
  clearOutput();controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),180000);
  busy(true);$('cancel').disabled=false;
  try{
    $('status').textContent='Чтение манифеста…';
    const p=await plan(item,controller.signal),chunks=[];let total=0;
    for(let i=0;i<p.parts.length;i++){
      $('status').textContent=`Загрузка части ${i+1} из ${p.parts.length}; ${(total/1048576).toFixed(1)} МиБ`;
      const part=p.parts[i];const data=await bytes(part.url,part.range,StreamParser.limit-total,controller.signal);chunks.push(data);total+=data.length;
    }
    let format=p.format;
    const first=chunks[0];
    if(format==='detect'){
      if(first[0]===0x47&&first[188]===0x47)format='ts';
      else {
        const info=SocialnetVK.audioFormat(combine(chunks),true);
        if(info.ext!=='aac')throw Error('Не удалось определить формат HLS-сегментов (ожидаются fMP4, AAC или MPEG-TS).');
        format=info.ext;
      }
    }
    if(format==='m4a'&&String.fromCharCode(...first.slice(4,8))!=='ftyp')throw Error('Отсутствует заголовок MP4: результат не сохранён.');
    const mime={m4a:'audio/mp4',aac:'audio/aac',ts:'video/mp2t'}[format];
    const blob=new Blob(chunks,{type:mime});output(blob,`vk-audio-${Date.now()}.${format}`,format);
    $('status').textContent='Файл собран. Прослушайте и проверьте песню перед загрузкой в socialnet.'+(format==='ts'?' MPEG-TS может не воспроизводиться в Chrome; откройте сохранённый файл в совместимом плеере. Это контейнер, без преобразования в MP3.':'');
  }catch(e){$('status').textContent=e.name==='AbortError'?'Остановлено или истекло время ожидания.':e instanceof TypeError?'Не удалось загрузить поток. Ссылка могла истечь или сервер ограничил доступ.':e.message;}
  finally{clearTimeout(timeout);controller=null;busy(false);$('cancel').disabled=true;}
};
window.addEventListener('beforeunload',()=>{controller?.abort();if(downloadURL)URL.revokeObjectURL(downloadURL);});
refresh().catch(()=>{$('status').textContent='Не удалось получить список потоков.';});
