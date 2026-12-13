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
