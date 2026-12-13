(()=>{
if(window.__snAutoImport)return;window.__snAutoImport=true;
void(async()=>{try{
/* Extension queue protocol client; media source URLs stay in the extension. */
function bridge(op, key, signal, onProgress) {
    return new Promise((resolve, reject) => {
        const id = crypto.randomUUID();
        const chunks = [];
        let size = 0, index = 0, settled = false;
        const finish = (error, value) => { if(settled)return; settled=true; clearTimeout(timer); window.removeEventListener("message", receive); signal?.removeEventListener("abort", cancel); if (error) {
            window.postMessage({ channel: "socialnet-vk:request", id, op: "cancel" }, location.origin);
            reject(error);
        }
        else
            resolve(value); };
        const cancel = () => finish(new Error("Импорт остановлен"));
        const receive = (e) => {
            const m = e.data;
            if (e.source !== window || e.origin !== location.origin || m?.channel !== "socialnet-vk:response" || m.id !== id)
                return;
            try {
                if (m.type === "error")
                    finish(new Error(typeof m.error === "string" ? m.error : "Ошибка расширения"));
                else if ((op === "catalogue" || op === "clearSources") && m.type === "catalogue")
                    finish(undefined, m.items);
                else if (op === "audio" && m.type === "progress") { onProgress?.(Number(m.bytes)||0, m); }
                else if (op !== "catalogue" && m.type === "chunk") {
                    if (m.index !== index++ || typeof m.data !== "string" || m.data.length > 90000)
                        throw Error("Повреждённый ответ расширения");
                    const decoded = atob(m.data);
                    size += decoded.length;
                    if (size > (op === "cover" ? 5 : 50) * 1024 * 1024)
                        throw Error("Максимум 50 МБ на трек");
                    chunks.push(Uint8Array.from(decoded, c => c.charCodeAt(0)));
                    onProgress?.(size);
                }
                else if (op !== "catalogue" && m.type === "done") {
                    if (size !== m.bytes || !size || !(op === "cover" ? ["jpg", "png", "gif"] : ["mp3", "aac", "m4a", "ogg", "flac", "wav"]).includes(m.ext))
                        throw Error("Аудиофайл получен не полностью");
                    finish(undefined, new File(chunks, `vk_${key}.${m.ext}`, { type: m.mime }));
                }
            }
            catch (e) {
                finish(e instanceof Error ? e : new Error("Неверный ответ расширения"));
            }
        };
        const timer = setTimeout(() => finish(new Error(op === "catalogue" ? "Расширение не отвечает. Установите его, разрешите перенос в эту вкладку и повторите." : "Истекло время загрузки трека. Обновите список в исходном сервисе.")), op === "catalogue" ? 8000 : 185000);
        window.addEventListener("message", receive);
        signal?.addEventListener("abort", cancel, { once: true });
        if (signal?.aborted) {
            cancel();
            return;
        }
        window.postMessage({ channel: "socialnet-vk:request", id, op, key }, location.origin);
    });
}

(function(root){
  // A separate, audio-free operation. Never guess a match by title or artist.
  async function repair({items,mapping,user,get,download,upload,check,report,missingReasons={}}){
    const totals={updated:0,skipped:0,failed:0};
    for(const item of items){
      check();
      const id=mapping[item.key];
      const skip=reason=>{totals.skipped++;report(item,reason);};
      if(!/^-?\d+_\d+$/.test(item.key)||typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)){skip(missingReasons[item.key]||'Пропущено: нет сохранённой связи с треком SocialNet');continue;}
      if(!item.has_cover){skip('Пропущено: в исходном сервисе не найдена обложка');continue;}
      try {
        const current=await get(`/tracks/${id}`);check();
        if(current.uploader_id!==user){skip('Пропущено: обложку может менять только загрузивший трек');continue;}
        const file=await download(item.key);check();
        const result=await upload(`/tracks/${id}/cover`,file,{upgrade_only:'true'});
        if(!result?.cover_url)throw Error('Сервер не подтвердил сохранение обложки');
        if(result.cover_url===current.cover_url){skip('Без изменений: крупнее текущей обложки не найдено');continue;}
        totals.updated++;
        report(item,`Обложка обновлена · ${result.cover_width} × ${result.cover_height}`);
      }catch(e){
        check();
        if(e.status===409){skip(`Без изменений: ${e.message||'источник не больше текущей обложки'}`);continue;}
        totals.failed++;report(item,`Ошибка обложки: ${e.message||'источник недоступен; обновите список в исходном сервисе и повторите'}`);
      }
    }
    return totals;
  }
  const api={repair};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.SocialnetCoverRepair=api;
})(typeof globalThis==='object'?globalThis:this);

(function(root){
  const normalize=value=>String(value||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const label=t=>JSON.stringify([normalize(t.artist),normalize(t.title)]);
  // Labels only reduce downloads. The server confirms identity by source SHA-256.
  async function restore({items,mapping,user,get,post,download,check,report,save,features}){
    const reasons=Object.create(null);let restored=0;
    const missing=items.filter(t=>!mapping[t.key]&&t.has_cover);
    if(!missing.length)return {restored,reasons};
    if(!features.includes('source_hash_restore'))return {restored,reasons};
    const labels=new Set(),seen=new Set();let cursor='';
    for(let page=0;page<100;page++){
      check();const result=await get(`/users/${user}/music?limit=50${cursor?'&before='+encodeURIComponent(cursor):''}`);check();
      if(!Array.isArray(result.items))throw Error('Не удалось прочитать библиотеку SocialNet.');
      for(const t of result.items)if(t.uploader_id===user)labels.add(label(t));
      if(!result.next_cursor)break;
      cursor=result.next_cursor;
      if(!Number.isInteger(cursor)||cursor<=0||seen.has(cursor)||page===99)throw Error('Не удалось полностью прочитать библиотеку SocialNet.');
      seen.add(cursor);
    }
    for(const t of missing){
      check();
      if(!labels.has(label(t))){reasons[t.key]='Пропущено: подходящей записи нет в вашей библиотеке';continue;}
      if(!t.available){reasons[t.key]='Нужна свежая ссылка источника для сверки исходного аудиофайла';continue;}
      try{
        report(t,'Проверка связи: скачивание исходника для сравнения хеша…');
        const file=await download(t.key);check();
        const bytes=await file.arrayBuffer();check();
        const digest=await crypto.subtle.digest('SHA-256',bytes);check();
        const sha=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
        const result=await post('/music/imports/restore',{key:'vk:'+t.key,source_sha256:sha,title:t.title,artist:t.artist});check();
        if(result.key!=='vk:'+t.key||!['imported','missing','ambiguous'].includes(result.state))throw Error('Неверный ответ восстановления связи.');
        if(result.state==='imported'){
          if(result.track?.uploader_id!==user||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(result.track?.id||''))throw Error('Не подтверждён владелец записи.');
          mapping[t.key]=result.track.id;save(t.key,result.track.id);restored++;
          report(t,'Связь восстановлена по хешу исходного аудиофайла');
        }else reasons[t.key]=result.state==='ambiguous'?'Пропущено: несколько ваших записей с одинаковым хешем; сначала разберите дубли':'Пропущено: исходный файл не совпал; другая кодировка требует ручной проверки';
      }catch(e){
        check();if(e.status===401||e.status===429)throw e;
        reasons[t.key]='Связь не восстановлена: '+String(e.message||'ошибка проверки');
      }
    }
    return {restored,reasons};
  }
  const api={restore};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.SocialnetLegacyCoverLinks=api;
})(typeof globalThis==='object'?globalThis:this);

// Durable phase policy. Source revisions are hashes; URLs never enter receipts.
globalThis.SocialnetImportQueue = {
 ready(state, revision, now=Date.now()) {
  if (!state || state.revision !== revision) return true;
  if (['done','failed','waiting_source'].includes(state.status)) return false;
  return (state.next || 0) <= now;
 },
 failure(error, previous, revision, now=Date.now()) {
  const code=Number(error.status)||Number(/HTTP\s+(\d{3})/.exec(error.message||'')?.[1])||0;
  const attempts=(previous?.revision===revision ? previous.attempts||0 : 0)+1;
  const transient=!code||[408,425,429,500,502,503,504].includes(code);
  const status=[403,404].includes(code)?'waiting_source':transient&&attempts<5?'retry':'failed';
  const delay=Math.max(10000*Math.pow(2,attempts-1),Number(error.retryAfterMs)||0,code===429?30000:0);
  return {status,revision,attempts,next:now+delay,code,message:String(error.message||'Не удалось завершить этап').replace(/https?:\/\/\S+/g,'[ссылка скрыта]').slice(0,300)};
 }
};

globalThis.SocialnetImportTools = {
 version:'0.1.46',
 safeMessage(value){return String(value||'').replace(/https?:\/\/[^\s]+/gi,'[ссылка скрыта]').replace(/(?:access_token|token|authorization|cookie)\s*[:=]\s*\S+/gi,'[секрет скрыт]').slice(0,500);},
 compatibility(c){
  if(c?.version!==1||!['playlist_identity','inspect','duplicates'].every(f=>c.features?.includes(f)))return 'Сначала обновите сервер SocialNet: нужен протокол импорта с проверкой, ID плейлистов и поиском дублей.';
  const current=this.version.split('.').map(Number),minimum=String(c.minimum_extension||'0.0.0').split('.').map(Number);
  for(let i=0;i<3;i++){if((current[i]||0)>(minimum[i]||0))break;if((current[i]||0)<(minimum[i]||0))return 'Обновите расширение: сервер требует версию '+c.minimum_extension;}
  return '';
 },
 groups(items){
  const groups=new Map();
  for(const t of items){
   for(const [id,value] of Object.entries(t.playlistSources||{})){
    if(!/^vk:-?\d{1,20}_\d{1,20}$/.test(id))continue;
    const g=groups.get(id)||{id,title:value.title,stable:true,items:[]};
    g.items.push({key:t.key,position:value.position??0});groups.set(id,g);
   }
   for(const title of t.playlists||[]){
    if(Object.values(t.playlistSources||{}).some(v=>v.title===title))continue;
    const id='name:'+title,g=groups.get(id)||{id,title,stable:false,items:[]};g.items.push({key:t.key,position:t.playlistOrder?.[title]??0});groups.set(id,g);
   }
  }
  for(const g of groups.values())g.items.sort((a,b)=>a.position-b.position||a.key.localeCompare(b.key));
  return [...groups.values()];
 },
 stage(state){
  if(!state)return 'Ожидает';
  return ({done:'Готово',running:'Выполняется',retry:'Повтор после '+new Date(state.next).toLocaleTimeString(),waiting_source:'Нужна свежая ссылка источника',failed:'Нужен ручной повтор'})[state.status]||'Ожидает';
 },
 comparePlaylist(expected,actual){
  const wanted=[...new Set(expected)],set=new Set(wanted),known=actual.filter(id=>set.has(id));
  return {missing:wanted.filter(id=>!actual.includes(id)),order_ok:known.length===wanted.length&&known.every((id,i)=>id===wanted[i]),extra:actual.filter(id=>!set.has(id)).length};
 }
};

(function(root){
  // The site may bundle its modules. Importing session.js then creates a second,
  // uninitialised singleton; authenticate through the existing HttpOnly session.
  async function connect(api){
    let current=null;
    const signedIn=async()=>{
      if(!await api.refresh()){current=null;throw Error('Сначала войдите в socialnet.');}
      const user=await api.get('/users/me');
      if(!Number.isSafeInteger(user?.id)||user.id<=0){current=null;throw Error('Не удалось подтвердить аккаунт SocialNet.');}
      return user;
    };
    current=await signedIn();
    const owner=current.id;
    async function verify(){
      const user=await signedIn();
      if(user.id!==owner){current=null;throw Error('Аккаунт SocialNet изменился. Откройте перенос заново.');}
      current=user;
    }
    const wrap=name=>async(...args)=>{await verify();return api[name](...args);};
    return {me:()=>current,get:wrap('get'),post:wrap('post'),upload:wrap('upload')};
  }
  const exported={connect};
  if(typeof module==='object'&&module.exports)module.exports=exported;
  else root.SocialnetImportSession=exported;
})(typeof globalThis==='object'?globalThis:this);

  const siteOrigin=location.origin;
  if(location.protocol!=='https:'&&!(location.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(location.hostname)))throw Error('Откройте socialnet по HTTPS.');
  const {upload,get,post,me}=await SocialnetImportSession.connect(await import(new URL('/static/app/api.js',siteOrigin).href));
  const user=me()?.id;
  if(!user)throw Error('Сначала войдите в socialnet.');
  const key=`sn-vk-import-${user}`,pendingKey=`sn-vk-auto-pending-${user}`,rows=new Map(),urls=new Set();
  let busy=false,closed=false,automatic=false,autoTimer,controller=new AbortController();
  let supported=false,features=[],lastPreflight=0,preflightSignature='',lastReport=null;
  const helpers=SocialnetImportTools;
  const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
  const until=Date.now()+7200000;
  const progress=()=>{const p=JSON.parse(localStorage.getItem(key)||'{"tracks":{},"playlists":{}}');if(!p||!p.tracks||!p.playlists)throw Error('История повреждена. Проверьте библиотеку перед очисткой.');return {...p,tracks:Object.assign(Object.create(null),p.tracks),playlists:Object.assign(Object.create(null),p.playlists),phases:Object.assign(Object.create(null),p.phases||{})};};
  const save=p=>localStorage.setItem(key,JSON.stringify(p));
  const check=()=>{if(closed||controller.signal.aborted||me()?.id!==user||Date.now()>until)throw Error('Операция остановлена или сеанс изменился.');};
  const el=(tag,text,parent)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(parent)parent.append(n);return n;};
  const panel=el('section',null,document.body);
  panel.style.cssText='position:fixed;inset:5%;z-index:2147483647;background:#fff;color:#17212b;padding:20px;border:2px solid #2787f5;border-radius:16px;overflow:auto;font:15px sans-serif;box-shadow:0 8px 40px #0006';
  panel.setAttribute('aria-label','Очередь переноса источника');
  el('h2','Перенос из источника · проверка и очередь',panel);
  el('p','Отметьте записи и нажмите «Перенести выбранные в socialnet»: аудио, обложки и плейлисты загрузятся без подготовки файлов. Для неоднозначного источника используйте прослушивание. «Включить автоперенос» загружает доступные файлы из каталога треков без прослушивания, пока открыта эта вкладка. Неопознанные сетевые кандидаты не переносятся. Это загрузка в socialnet, без отдельной копии в папке «Загрузки».',panel);
  const toolbar=el('div',null,panel),status=el('p','',panel),summary=el('div',null,panel),review=el('div',null,panel),list=el('div',null,panel);
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  el('p','HLS / DASH собираются в аудиофайл автоматически. Для одновременной копии на ПК включите «Автоскачивание» на странице скачивания расширения.',panel);
  const button=(text,parent,fn)=>{const b=el('button',text,parent);b.style.cssText='margin:4px;padding:8px;border-radius:8px;border:1px solid #bbc;background:#eef5ff;color:#174b86';b.onclick=()=>Promise.resolve().then(fn).catch(e=>{status.textContent=helpers.safeMessage(e.message);});return b;};
  const objectURL=f=>{const u=URL.createObjectURL(f);urls.add(u);return u;};
  const release=u=>{if(u){URL.revokeObjectURL(u);urls.delete(u);}};
  async function exclusive(fn){if(busy)throw Error('Дождитесь завершения операции или отмените её.');busy=true;controller=new AbortController();try{check();await fn();}finally{busy=false;renderStages();}}
  const outcome=(r,text)=>{r.state=text;r.note.textContent=text;};
  const progressText=(n,p)=>p?.stage==='manifest'?'Чтение манифеста…':p?.stage==='retry'?`Временная ошибка сети · повтор ${p.attempt}/2`:p?.stage==='segment'?`Сборка сегмента ${p.part} / ${p.total} · ${(n/1048576).toFixed(1)} МБ`:`Загрузка: ${(n/1048576).toFixed(1)} МБ`;
  async function refresh(){
    const items=await bridge('catalogue',undefined,controller.signal);check();
    if(!Array.isArray(items)||items.length>5000)throw Error('Неверный каталог.');
    for(const t of items){
      if(!/^-?\d+_\d+$/.test(t.key))continue;
      const old=rows.get(t.key);if(old){old.track=t;old.pick.disabled=!t.available&&!progress().tracks[t.key];if(old.pick.disabled)old.pick.checked=false;continue;}
      const card=el('article',null,list);card.style.cssText='border-top:1px solid #ddd;padding:14px 0';el('strong',`${t.artist} — ${t.title}`,card);
      const r={track:t,card,file:null,cover:null,confirmed:false,state:'Ожидает проверки'};rows.set(t.key,r);
      const priorCover=progress().phases[`cover:${t.key}`];
      r.skipCover=priorCover?.revision==='skip';
      if(priorCover?.revision?.startsWith('custom:'))r.coverRevision=priorCover.revision;
      r.stages=el('p','',card);r.stages.setAttribute('aria-live','polite');
      r.note=el('p',t.available?(t.is_stream?'Поток · будет собран автоматически':'Аудиофайл готов к загрузке'):`Недоступная запись · ${t.reason||'ссылка не получена'}`,card);
      const audio=el('audio',null,card);audio.controls=true;audio.preload='none';r.audio=audio;
      const label=el('label',null,card),verified=el('input',null,label);verified.type='checkbox';verified.disabled=true;r.verified=verified;el('span',' Прослушал: это нужная песня',label);
      const pickLabel=el('label',null,card),pick=el('input',null,pickLabel);pick.type='checkbox';pick.checked=!!t.available||!!progress().tracks[t.key];pick.disabled=!t.available&&!progress().tracks[t.key];r.pick=pick;el('span',' Выбрать для переноса',pickLabel);
      audio.onplaying=()=>{verified.disabled=false;};verified.onchange=()=>{r.confirmed=verified.checked;};
      button('Загрузить для прослушивания',card,()=>exclusive(async()=>{
        outcome(r,'Загрузка для проверки…');r.confirmed=false;verified.checked=false;verified.disabled=true;release(r.audioURL);r.file=null;audio.removeAttribute('src');
        try{if([...rows.values()].reduce((sum,x)=>sum+(x.file?.size||0),0)>200*1048576)throw Error('Перенесите проверенные файлы или очистите очередь: лимит предпросмотра 250 МБ.');r.file=await bridge('audio',t.key,controller.signal,(n,p)=>outcome(r,progressText(n,p)));check();r.audioURL=objectURL(r.file);audio.src=r.audioURL;outcome(r,`Готов к прослушиванию · ${(r.file.size/1048576).toFixed(1)} МБ`);}catch(e){outcome(r,`Ошибка загрузки: ${e.message}`);throw e;}
      }));
      const img=el('img',null,card);img.alt='Предпросмотр обложки';img.style.cssText='display:none;width:80px;height:80px;object-fit:cover';
      const showCover=f=>{release(r.coverURL);r.cover=f;r.coverRevision='custom:'+crypto.randomUUID();r.skipCover=false;r.coverURL=objectURL(f);img.src=r.coverURL;img.style.display='block';};
      button('Показать обложку',card,()=>exclusive(async()=>{const f=await bridge('cover',t.key,controller.signal);check();showCover(f);}));
      const input=el('input',null,card);input.type='file';input.accept='image/jpeg,image/png,image/gif';input.setAttribute('aria-label','Заменить обложку');
      input.onchange=()=>{const f=input.files?.[0];if(!f)return;if(busy){status.textContent='Дождитесь завершения операции.';return;}if(!['image/jpeg','image/png','image/gif'].includes(f.type)||f.size>5242880){status.textContent='Нужна обложка JPEG, PNG или GIF до 5 МБ.';return;}showCover(f);};
      button('Без обложки',card,()=>{if(busy)return;r.skipCover=true;r.cover=null;release(r.coverURL);img.style.display='none';});
      button('Повторить перенос',card,()=>run([r],false,false,true));
      button('Повторить этапы автоматически',card,()=>run([r],true,false,true));
      if(progress().tracks[t.key])outcome(r,'Уже перенесён · повторного создания не будет');
    }
    status.textContent=`Записей: ${rows.size}. Файлы и потоки: ${items.filter(t=>t.available).length}. Недоступные: ${items.filter(t=>!t.available).length}. HLS / DASH собираются автоматически. Неопознанные сетевые файлы не переносятся.`;
  }
  async function capabilities(){
    if(supported)return;
    let result;
    try{result=await get('/music/imports/capabilities');}catch(e){if(e.status===404)throw Error('Обновите сервер SocialNet: нужен безопасный импорт версии 1.');throw e;}check();
    const incompatible=helpers.compatibility(result);if(incompatible)throw Error(incompatible);
    features=result.features||[];supported=true;
  }
  async function phase(name,revision,fn,force=false){
    let p=progress(),state=p.phases[name];
    if(force && state?.status!=='done'){delete p.phases[name];save(p);state=null;}
    if(!SocialnetImportQueue.ready(state,revision))return state?.status==='done';
    if((p.retryUntil||0)>Date.now())return false;
    p.phases[name]={...state,status:'running',revision};save(p);
    try{await fn();p=progress();p.phases[name]={status:'done',revision};save(p);return true;}
    catch(e){
      p=progress();const failed=SocialnetImportQueue.failure(e,state,revision);p.phases[name]=failed;
      if(failed.code===429)p.retryUntil=failed.next;save(p);
      if(e.status===401)throw e;
      return false;
    }
  }
  const phaseMessage=state=>state?.status==='retry'?`Повтор ${state.attempts+1}/5 после ${new Date(state.next).toLocaleTimeString()}`:state?.status==='waiting_source'?'Ожидается новая ссылка из источника':state?.status==='failed'?'Автоповторы исчерпаны или сервер отклонил запрос. Нажмите «Повторить ошибки»':'';
  async function transfer(r,auto=false,force=false){
    check();const t=r.track,audioPhase=`audio:${t.key}`,coverPhase=`cover:${t.key}`;
    const revision=progress().tracks[t.key]?'saved':t.source_revision||'initial';
    await phase(audioPhase,revision,async()=>{
      let p=progress(),id=p.tracks[t.key];
      if(id){try{await get(`/tracks/${id}`);return;}catch(e){if(e.status!==404)throw e;delete p.tracks[t.key];save(p);}}
      try{const found=await get(`/music/imports/tracks/${encodeURIComponent('vk:'+t.key)}`);check();id=found.id;}catch(e){if(e.status!==404)throw e;}
      if(!id){
        // Older versions had no receipt: never silently resend an ambiguous upload.
        if(localStorage.getItem(pendingKey)===t.key)throw Object.assign(Error('Проверьте незавершённую загрузку старой версии.'),{status:409});
        if(auto){if(!t.available)throw Object.assign(Error('Нужна новая ссылка из источника.'),{status:403});outcome(r,'Загрузка аудио…');r.file=await bridge('audio',t.key,controller.signal,(n,p)=>outcome(r,progressText(n,p)));check();}
        else if(!r.file||!r.confirmed)throw Object.assign(Error('Сначала прослушайте и подтвердите файл.'),{status:422});
        check();outcome(r,'Сохранение аудио…');
        const result=await upload('/tracks',r.file,{title:t.title,artist:t.artist,import_key:'vk:'+t.key});id=result?.id;
      }
      if(!/^[a-f0-9-]{36}$/i.test(id||''))throw Error('Сервер не подтвердил сохранение. Повтор проверит результат по ключу.');
      p=progress();p.tracks[t.key]=id;save(p);
      if(localStorage.getItem(pendingKey)===t.key)localStorage.removeItem(pendingKey);
    },force);
    const id=progress().tracks[t.key];
    if(!id){const state=progress().phases[audioPhase];outcome(r,`Аудио: ${phaseMessage(state)} · ${state?.message||''}`);r.file=null;return;}
    check();
    const coverRevision=r.skipCover?'skip':r.coverRevision||(t.has_cover?(t.cover_revision||'cover'):'none');
    const covered=await phase(coverPhase,coverRevision,async()=>{
      if(coverRevision.startsWith('custom:')&&!r.cover)throw Object.assign(Error('Выберите свою обложку повторно: файл не сохраняется после закрытия вкладки.'),{status:422});
      if(r.skipCover||(!r.cover&&!t.has_cover))return;
      outcome(r,'Аудио сохранено · обложка…');
      const cover=r.cover||await bridge('cover',t.key,controller.signal);check();
      await upload(`/tracks/${id}/cover`,cover,r.cover?{}:{upgrade_only:'true'});
    },force);
    const state=progress().phases[coverPhase];
    outcome(r,covered?'Аудио и обложка готовы':`Аудио сохранено. Обложка: ${phaseMessage(state)} · ${state?.message||''}`);
    r.audio.pause();r.audio.removeAttribute('src');release(r.audioURL);r.file=null;r.confirmed=false;r.verified.checked=false;r.verified.disabled=true;
  }
  const groups=()=>helpers.groups([...rows.values()].map(r=>r.track));
  const groupKey=g=>g.stable?g.id:g.title;
  const groupPhase=g=>`playlist:${groupKey(g)}`;
  function renderStages(){
    if(lastReport?.operation==='covers'){summary.textContent=`Обложки: обновлено ${lastReport.updated}, пропущено ${lastReport.skipped}, ошибок ${lastReport.failed}. Восстановлено связей: ${lastReport.restored}.`;return;}
    const p=progress(),memberships=new Map();let done=0,errors=0;
    for(const g of groups())for(const t of g.items){const entries=memberships.get(t.key)||[];entries.push(['Плейлист «'+g.title+'»',p.phases[groupPhase(g)]]);memberships.set(t.key,entries);}
    for(const r of rows.values()){
      const stages=[['Аудио',p.phases['audio:'+r.track.key]],['Обложка',p.phases['cover:'+r.track.key]]];
      stages.push(...(memberships.get(r.track.key)||[]));
      if(stages.every(([,v])=>v?.status==='done'))done++;
      if(stages.some(([,v])=>['failed','waiting_source','retry'].includes(v?.status)))errors++;
      r.stages.textContent=stages.map(([name,v])=>name+': '+helpers.stage(v)+(v?.message?' · '+helpers.safeMessage(v.message):'')).join(' | ');
    }
    summary.textContent=`Завершено этапов для треков: ${done} / ${rows.size}. Требуют внимания: ${errors}.`;
  }
  async function inspect(selection){
    await capabilities();const results=[];
    for(let i=0;i<selection.length;i+=100){
      check();const part=selection.slice(i,i+100),p=progress();
      const result=await post('/music/imports/inspect',{items:part.map(r=>({key:'vk:'+r.track.key,track_id:p.tracks[r.track.key]||''}))});check();
      if(!Array.isArray(result?.items)||result.items.length!==part.length)throw Error('Неполный ответ проверки импорта.');
      const indexed=new Map(result.items.map(t=>[t.key,t]));
      for(const r of part){
        const v=indexed.get('vk:'+r.track.key);if(!v||!['new','imported','removed'].includes(v.state))throw Error('Некорректный ответ проверки импорта.');
        const current=progress();
        if(v.state==='imported'){
          if(!/^[a-f0-9-]{36}$/i.test(v.track?.id)||v.track.uploader_id!==user)throw Error('Не подтверждён владелец импортированного трека.');
          current.tracks[r.track.key]=v.track.id;
          current.phases['audio:'+r.track.key]={status:'done',revision:'saved'};
        }else if(current.tracks[r.track.key]){delete current.tracks[r.track.key];delete current.phases['audio:'+r.track.key];delete current.phases['cover:'+r.track.key];}
        save(current);r.inspected=v;results.push({r,...v});
      }
    }
    return results;
  }
  async function preflight(selection=[...rows.values()]){
    const result=await inspect(selection);review.replaceChildren();el('h3','Перед переносом',review);
    const p=progress(),counts={new:0,imported:0,unavailable:0,removed:0};
    for(const v of result){counts[v.state]++;if(v.state==='new'&&!v.r.track.available)counts.unavailable++;}
    el('p',`Новых: ${counts.new}. Уже импортировано: ${counts.imported}. Без свежего источника: ${counts.unavailable}. Снято с публикации: ${counts.removed}.`,review);
    for(const g of groups()){
      const pid=p.playlists[groupKey(g)];let description='Новый плейлист';
      const expected=[...new Set(g.items.map(t=>p.tracks[t.key]).filter(Boolean))];
      if(pid){try{const pl=await get(`/playlists/${pid}`);check();const comparison=helpers.comparePlaylist(expected,(pl.tracks||[]).map(t=>t.id));description=`Добавить известных: ${comparison.missing.length}; порядок ${comparison.order_ok?'совпадает':'обновится'}; остальные ${comparison.extra} сохранятся`;}catch(e){if(e.status!==404)throw e;description='Плейлист удалён — будет создан заново';}}
      el('p',`${g.title} · ${g.stable?g.id:'без ID источника, по названию'} · ${g.items.length} найдено · ${description}`,review);
    }
    const completed=progress();delete completed.phases.preparation;save(completed);
    lastPreflight=Date.now();preflightSignature=selection.map(r=>r.track.key).join(',');
    return counts;
  }
  async function playlists(selection,force=false){
    const all=helpers.groups(selection.map(r=>r.track));
    for(const g of all){
      check();const p=progress(),ids=[...new Set(g.items.map(t=>p.tracks[t.key]).filter(Boolean))];
      if(!ids.length)continue;
      const revision=JSON.stringify([g.title,ids]);
      const importKey='vk-playlist:'+await hash(g.stable?g.id:g.title),name=groupKey(g);
      const ok=await phase(groupPhase(g),revision,async()=>{
        let p=progress(),pid=p.playlists[name],previous='';
        // Migrate a legacy binding only when the title identifies exactly one source.
        if(!pid&&g.stable&&p.playlists[g.title]&&all.filter(x=>x.title===g.title).length===1){pid=p.playlists[g.title];previous='vk-playlist:'+await hash(g.title);}
        if(pid){try{await get(`/playlists/${pid}`);}catch(e){if(e.status!==404)throw e;pid=null;previous='';}}
        const result=await post('/music/imports/playlists',{import_key:importKey,title:g.title,playlist_id:pid||0,previous_import_key:previous,track_ids:ids});check();
        if(!Number.isInteger(result?.id))throw Error('Не подтверждена синхронизация плейлиста.');
        p=progress();p.playlists[name]=result.id;if(previous)delete p.playlists[g.title];save(p);
      },force);
      if(!ok){const state=progress().phases[groupPhase(g)];status.textContent=`Плейлист «${g.title}»: ${phaseMessage(state)} · ${state?.message||''}`;}
    }
  }
  async function mediaAvailable(path){
    if(!path)return false;
    const u=new URL(path,siteOrigin);if(u.origin!==siteOrigin||!/^\/(audio|audio-covers|media|uploads)\//.test(u.pathname))return null;
    const res=await fetch(u.href,{method:'HEAD',credentials:'same-origin',redirect:'error',signal:controller.signal});check();
    if(res.status===405)return null;return res.ok;
  }
  async function verifyResult(){
    const inspected=await inspect([...rows.values()]);const items=[];
    review.replaceChildren();el('h3','Проверка результата',review);
    for(const v of inspected){
      check();const issues=[];let audio=null,cover=null;
      if(v.state!=='imported')issues.push(v.state==='removed'?'Снято с публикации':'Не импортирован');
      else {
        const expected=Number(v.r.track.duration),actual=Number(v.track.duration_sec);
        if(expected>0&&Math.abs(expected-actual)>Math.max(2,expected*.02))issues.push(`Длительность: ожидалось ${expected} с, получено ${actual} с`);
        try{audio=await mediaAvailable(v.track.url);if(audio!==true)issues.push(audio===false?'Аудиофайл недоступен':'Доступность аудио не подтверждена');}catch(e){issues.push('Аудио: '+helpers.safeMessage(e.message));}
        if(v.r.track.has_cover&&!v.r.skipCover){try{cover=await mediaAvailable(v.track.cover_large_url||v.track.cover_url);if(cover!==true)issues.push('Обложка недоступна или не проверена');}catch(e){issues.push('Обложка: '+helpers.safeMessage(e.message));}}
      }
      const entry={key:v.r.track.key,title:v.r.track.title,artist:v.r.track.artist,track_id:v.track?.id||null,state:v.state,audio_available:audio,cover_available:cover,issues};items.push(entry);
      el('p',`${entry.artist} — ${entry.title}: ${issues.length?issues.join('; '):'Проверено'}`,review);
    }
    const playlistResults=[];
    for(const g of groups()){
      const p=progress(),pid=p.playlists[groupKey(g)],expected=[...new Set(g.items.map(t=>p.tracks[t.key]).filter(Boolean))];
      let result={source:g.id,title:g.title,found:g.items.length,imported:expected.length,id:pid||null};
      if(pid){try{const pl=await get(`/playlists/${pid}`);check();Object.assign(result,helpers.comparePlaylist(expected,(pl.tracks||[]).map(t=>t.id)));}catch(e){result.error=helpers.safeMessage(e.message);}}
      else result.error='Плейлист не создан';
      playlistResults.push(result);el('p',`${g.title}: ${expected.length} / ${g.items.length} найденных треков; ${result.error||('порядок '+(result.order_ok?'верен':'не совпадает')+', пропущено '+result.missing.length+', дополнительных '+result.extra)}`,review);
    }
    lastReport={version:helpers.version,date:new Date().toISOString(),scope:'Только собранный каталог; полнота каталога источника не подтверждается',items,playlists:playlistResults};
    status.textContent=`Проверка завершена. Треков с замечаниями: ${items.filter(t=>t.issues.length).length} / ${items.length}. Отчёт доступен для скачивания.`;
  }
  async function findDuplicates(){
    await capabilities();const result=await get('/music/imports/duplicates');check();review.replaceChildren();
    if(!Array.isArray(result.groups))throw Error('Неверный ответ поиска дублей.');
    el('h3','Одинаковые исходные файлы',review);
    el('p','Выберите сохраняемую запись. Объединение изменит только вашу библиотеку и ваши плейлисты. Исходные файлы, ссылки и чужие библиотеки сохранятся.',review);
    if(!result.groups.length)el('p','Дубли с одинаковым хешем файла не найдены. Разные кодировки одной песни могут не совпасть.',review);
    for(const group of result.groups){
      const box=el('article',null,review),select=el('select',null,box);select.setAttribute('aria-label','Какую запись оставить');
      for(const t of group){const option=el('option',`${t.artist} — ${t.title} · ${t.duration_sec} с · ${t.cover_url?'с обложкой':'без обложки'} · ${t.id}`,select);option.value=t.id;}
      button('Объединить выбранную группу',box,()=>exclusive(async()=>{
        const keep=select.value,duplicates=group.filter(t=>t.id!==keep).slice(0,49).map(t=>t.id);
        if(!group.some(t=>t.id===keep)||!duplicates.length)throw Error('Выберите сохраняемую запись.');
        if(!confirm(`Оставить ${keep} в вашей библиотеке и заменить ${duplicates.length} дублей в ваших плейлистах? Исходные файлы останутся доступны.`))return;
        await post('/music/imports/duplicates/merge',{keep_id:keep,duplicate_ids:duplicates});check();lastReport=null;lastPreflight=0;
        const p=progress();for(const k of Object.keys(p.tracks))if(duplicates.includes(p.tracks[k]))p.tracks[k]=keep;save(p);
        await findDuplicates();status.textContent='Группа объединена. Исходные файлы сохранены.';
      }));
    }
    if(result.more)el('p','Показана часть дублей: до 100 групп по 50 записей. После объединения повторите поиск.',review);
  }
  async function run(selection,auto=false,follow=false,force=false){await exclusive(()=>navigator.locks.request(`sn-vk-auto-${user}`,{ifAvailable:true},async lock=>{
    lastReport=null;
    if(!lock)throw Error('Перенос работает в другой вкладке.');await capabilities();
    const signature=selection.map(r=>r.track.key).join(',');if(!lastPreflight||Date.now()-lastPreflight>300000||signature!==preflightSignature)await preflight(selection);let done=0;
    for(const r of selection){check();if(auto&&follow&&!automatic)break;if((progress().retryUntil||0)>Date.now()){status.textContent=`Сервер ограничил запросы. Продолжение после ${new Date(progress().retryUntil).toLocaleTimeString()}`;break;}status.textContent=`Очередь: ${++done} / ${selection.length}`;await transfer(r,auto,force);}
    check();await playlists([...rows.values()].filter(r=>selection.includes(r)||progress().tracks[r.track.key]),force);
  }));}
  const stopAuto=()=>{automatic=false;clearTimeout(autoTimer);};
  async function autoTick(){
    if(!automatic||closed)return;
    try{
      if(Date.now()>until||me()?.id!==user)throw Error('Сеанс автопереноса завершён.');
      if(!busy&&(progress().retryUntil||0)<=Date.now()){
        await exclusive(refresh);
        const selection=[...rows.values()].filter(r=>r.track.available||progress().tracks[r.track.key]);
        await run(selection,true,true);
      }
    }catch(e){
      const p=progress(),failed=SocialnetImportQueue.failure(e,p.phases.preparation,'preparation');
      p.phases.preparation=failed;
      if(failed.status==='retry'&&!controller.signal.aborted&&me()?.id===user&&Date.now()<until){p.retryUntil=failed.next;save(p);status.textContent=`Проверка временно недоступна. Повтор после ${new Date(failed.next).toLocaleTimeString()}`;}
      else{save(p);stopAuto();status.textContent=`Автоперенос остановлен: ${helpers.safeMessage(e.message)}`;}
    }
    if(automatic)autoTimer=setTimeout(autoTick,10000);
  }
  button('Выбрать доступные',toolbar,()=>{if(busy)throw Error('Дождитесь окончания операции.');for(const r of rows.values())r.pick.checked=!!r.track.available;});
  button('Снять выбор',toolbar,()=>{if(busy)throw Error('Дождитесь окончания операции.');for(const r of rows.values())r.pick.checked=false;});
  button('Перенести выбранные в socialnet',toolbar,async()=>{
    if(automatic)throw Error('Сначала остановите автоперенос.');
    const selection=[...rows.values()].filter(r=>r.pick.checked&&(r.track.available||progress().tracks[r.track.key]));
    if(!selection.length)throw Error('Выберите доступные записи.');
    if(!confirm('Перенести выбранные треки ('+selection.length+') с обложками прямо в socialnet?'))return;
    await run(selection,true);
  });
  button('Обновить обложки перенесённых треков',toolbar,async()=>{
    if(automatic)throw Error('Сначала остановите автоперенос.');
    await exclusive(()=>navigator.locks.request(`sn-vk-auto-${user}`,{ifAvailable:true},async lock=>{
      if(!lock)throw Error('Перенос работает в другой вкладке.');
      await refresh();check();
      // Browser storage can be cleared or belong to a different installation.
      // Restore only server-confirmed identities before attempting artwork repair.
      await inspect([...rows.values()]);check();
      const items=[...rows.values()].map(r=>r.track),mapping=progress().tracks;
      const restored=await SocialnetLegacyCoverLinks.restore({items,mapping,user,get,post,features,check,
        download:key=>bridge('audio',key,controller.signal),report:(t,text)=>outcome(rows.get(t.key),text),
        save:(k,id)=>{const p=progress();p.tracks[k]=id;p.phases['audio:'+k]={status:'done',revision:'saved'};save(p);}});
      const result=await SocialnetCoverRepair.repair({items,mapping,user,get,upload,missingReasons:restored.reasons,
        download:key=>bridge('cover',key,controller.signal),check,report:(t,text)=>outcome(rows.get(t.key),text)});
      lastReport={operation:'covers',date:new Date().toISOString(),...result,restored:restored.restored,items:[...rows.values()].map(r=>({key:r.track.key,status:helpers.safeMessage(r.state)}))};
      status.textContent=`Обложки: обновлено ${result.updated}, пропущено ${result.skipped}, ошибок ${result.failed}. Музыка повторно на сервер не загружалась. Причины — у каждой записи.`;
    }));
  });
  button('Предварительная проверка',toolbar,()=>exclusive(()=>preflight()));
  button('Проверить результат',toolbar,()=>exclusive(verifyResult));
  button('Найти старые дубли',toolbar,()=>exclusive(findDuplicates));
  button('Скачать отчёт',toolbar,()=>{const report=lastReport||{date:new Date().toISOString(),items:[...rows.values()].map(r=>({key:r.track.key,title:r.track.title,artist:r.track.artist,status:helpers.safeMessage(r.state),phases:{audio:progress().phases['audio:'+r.track.key],cover:progress().phases['cover:'+r.track.key]},track_id:progress().tracks[r.track.key]||null})),pending:localStorage.getItem(pendingKey)};const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='vk-socialnet-transfer.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
  button('Включить автоперенос',toolbar,async()=>{
    if(automatic)return;
    automatic=true;await autoTick();
  });
  button('Остановить автоперенос',toolbar,()=>{stopAuto();controller.abort();status.textContent='Автоперенос остановлен. Текущая отправка может завершиться.';});
  button('Обновить найденное',toolbar,()=>exclusive(refresh));
  button('Перенести подтверждённые',toolbar,()=>run([...rows.values()].filter(r=>r.confirmed),false,false,true));
  button('Повторить ошибки',toolbar,()=>run([...rows.values()].filter(r=>r.track.available||progress().tracks[r.track.key]),true,false,true));
  button('Отменить очередь',toolbar,()=>{stopAuto();controller.abort();status.textContent='Очередь отменена. Уже отправленный файл может завершить загрузку; результат будет сохранён.';});
  button('Разобрать незавершённую загрузку',toolbar,()=>exclusive(async()=>{
    const pending=localStorage.getItem(pendingKey);if(!pending){status.textContent='Незавершённых загрузок нет.';return;}
    const value=prompt(`Запись источника ${pending}. Если файл появился в библиотеке, вставьте UUID записи socialnet. Если точно отсутствует — введите НЕТ.`);if(value===null)return;
    if(value==='НЕТ'){if(!confirm('Подтверждаете отсутствие файла? Иначе повтор создаст дубликат.'))return;}
    else{const id=value.trim();if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Нужен UUID записи.');const t=await get(`/tracks/${id}`);if(t.uploader_id!==user)throw Error('Это не ваша запись.');const p=progress();p.tracks[pending]=id;save(p);}
    localStorage.removeItem(pendingKey);status.textContent='Состояние уточнено. Можно повторить перенос.';
  }));
  const clearQueue=()=>{stopAuto();for(const r of rows.values())r.audio.pause();for(const u of urls)URL.revokeObjectURL(u);urls.clear();rows.clear();list.replaceChildren();};
  button('Очистить очередь',toolbar,()=>exclusive(async()=>{clearQueue();status.textContent='Очередь очищена. История сохранена.';}));
  button('Очистить найденные ссылки',toolbar,()=>exclusive(async()=>{await bridge('clearSources',undefined,controller.signal);clearQueue();status.textContent='Ссылки, очередь и сетевые наблюдения очищены. Автосбор остановлен.';}));
  button('Очистить историю переноса',toolbar,()=>exclusive(async()=>{if(!confirm('Удалить локальную историю? Музыка останется; повторный перенос может создать дубликаты.'))return;if(localStorage.getItem(pendingKey))throw Error('Сначала разберите незавершённую загрузку.');localStorage.removeItem(key);status.textContent='История очищена. Серверные записи сохранены.';}));
  button('Закрыть',toolbar,()=>{if(busy)throw Error('Отмените очередь и дождитесь результата текущей отправки.');closed=true;controller.abort();clearQueue();panel.remove();window.__snAutoImport=false;});
  window.addEventListener('pagehide',()=>{closed=true;controller.abort();clearQueue();window.__snAutoImport=false;},{once:true});
  await exclusive(refresh);

}catch(e){window.__snAutoImport=false;alert(e.message);}
})();})();
