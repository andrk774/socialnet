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
