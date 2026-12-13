// Durable catalogue contains metadata only; grants, cookies and signed URLs stay in session.
globalThis.VKCatalogue = {
 key:'vk-catalogue-v1',
 clean(items){
  if(!Array.isArray(items)||items.length>5000)throw Error('Некорректный каталог.');
  return items.filter(t=>t&&/^-?\d{1,20}_\d{1,20}$/.test(t.key)).map(t=>({
   key:t.key,title:SocialnetVK.clean(t.title),artist:SocialnetVK.clean(t.artist),duration:Number(t.duration)>0?Number(t.duration):null,
   had_cover:!!(t.cover||t.had_cover),restored:true,
   reason:'Каталог восстановлен. Откройте исходный плейлист источника и включите автосбор для обновления ссылок.',
   playlists:(t.playlists||[]).filter(n=>typeof n==='string').slice(0,20).map(n=>SocialnetVK.clean(n,100)),
   playlistOrder:Object.fromEntries(Object.entries(t.playlistOrder||{}).filter(([n,p])=>Number.isInteger(p)&&p>=0&&p<5000).slice(0,20)),
   playlistSources:Object.fromEntries(Object.entries(t.playlistSources||{}).filter(([id,v])=>/^vk:-?\d{1,20}_\d{1,20}$/.test(id)&&Number.isInteger(v?.position)&&v.position>=0&&v.position<5000).slice(0,20).map(([id,v])=>[id,{title:SocialnetVK.clean(v.title,100),position:v.position}]))
  }));
 },
 async read(){
  const s=await chrome.storage.session.get('catalogue');
  if(Array.isArray(s.catalogue))return s.catalogue;
  const raw=(await chrome.storage.local.get(this.key))[this.key];
  const items=this.clean(raw?.items||[]);await chrome.storage.session.set({catalogue:items});return items;
 },
 async write(items){
  const saved={version:1,updatedAt:Date.now(),items:this.clean(items)};
  if(new TextEncoder().encode(JSON.stringify(saved)).length>7000000)throw Error('Каталог слишком большой для сохранения. Уменьшите очередь.');
  await chrome.storage.local.set({[this.key]:saved});
  await chrome.storage.session.set({catalogue:items});
 },
 async clear(){await chrome.storage.local.remove(this.key);await chrome.storage.session.remove('catalogue');}
};
