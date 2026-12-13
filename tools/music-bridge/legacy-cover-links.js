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
