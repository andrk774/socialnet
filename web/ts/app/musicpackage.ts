export interface PackageTrack {file:string;title:string;artist:string;cover?:string;playlists:string[]}
export function parseMusicPackage(raw:unknown):PackageTrack[]{
 if(!Array.isArray(raw)&&(!raw||typeof raw!=='object'||(raw as {format?:unknown}).format!=='socialnet.music-package'||(raw as {version?:unknown}).version!==1))throw Error('Неизвестный формат или версия пакета.');
 const list=Array.isArray(raw)?raw:(raw as {tracks?:unknown})?.tracks;
 if(!Array.isArray(list)||!list.length||list.length>1000)throw Error('Ожидается список от 1 до 1000 треков.');
 const safe=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=240&&!/[\\/\x00-\x1f]/.test(v)&&v!=='.'&&v!=='..';
 const names=new Set<string>();
 return list.map((x:unknown)=>{const t=x as PackageTrack;if(!t||!safe(t.file)||typeof t.title!=='string'||!t.title.trim()||t.title.length>200||typeof t.artist!=='string'||t.artist.length>200||!Array.isArray(t.playlists??[])||(t.playlists??[]).some(p=>typeof p!=='string'||!p.trim()||p.length>100)||(t.playlists??[]).length>20||(t.cover!==undefined&&!safe(t.cover)))throw Error('Некорректное описание трека. Файлы должны быть указаны без пути.');if(names.has(t.file))throw Error('Повтор имени файла в списке: '+t.file);names.add(t.file);return {...t,title:t.title.trim(),artist:t.artist.trim(),playlists:t.playlists??[]};});
}
export const musicIdentity=(t:{title:string;artist:string})=>JSON.stringify([t.artist.trim().toLocaleLowerCase(),t.title.trim().toLocaleLowerCase()]);
export function packageFiles(t:PackageTrack,files:File[]){const find=(name:string)=>{const matched=files.filter(f=>f.name===name);return matched.length===1?matched[0]:undefined;};return {audio:find(t.file),cover:t.cover?find(t.cover):undefined};}
