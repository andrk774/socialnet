import {games, shellVersion} from './manifest.mjs';
export {games};
const ROOT='/static/games/', META='sn-arcade-metadata-v1';
const metaURL=id=>new URL(`${ROOT}_installed/${id}`,location.origin).href;
const lock=(id,fn)=>navigator.locks?navigator.locks.request('sn-arcade-'+id,fn):fn();
async function retireLegacy(id){
  if(id!=='tetris')return;
  // The old worker is cache-first: waiting for the new game page to migrate
  // cannot work when that worker keeps serving the previous page offline.
  for(const r of await navigator.serviceWorker.getRegistrations())if(r.scope===new URL(ROOT+'tetris/',location.origin).href)await r.unregister();
  for(const n of await caches.keys())if(n.startsWith('sn-tetris-'))await caches.delete(n);
}
export const bytes=n=>n<1024?`${n} Б`:n<1048576?`${(n/1024).toFixed(1)} КБ`:`${(n/1048576).toFixed(1)} МБ`;
async function read(id){const r=await(await caches.open(META)).match(metaURL(id));return r?await r.json():null}
export async function installed(id){
  const m=await read(id);if(!m)return null;
  const c=await caches.open(m.cache);
  for(const f of m.files)if(!await c.match(new URL(ROOT+f,location.origin)))return {...m,broken:true};
  return m;
}
export async function setup(){
  if(!('serviceWorker' in navigator)||!('caches' in window))throw Error('Этот браузер не поддерживает офлайн-игры.');
  const existing=(await navigator.serviceWorker.getRegistrations()).find(r=>r.scope===new URL(ROOT,location.origin).href);
  const reg=existing?.active&&!navigator.onLine?existing:await navigator.serviceWorker.register(ROOT+'sw.js',{scope:ROOT,updateViaCache:'none'});
  const w=reg.installing||reg.waiting;
  if(w&&w.state!=='activated')await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error('Не удалось подготовить офлайн-каталог. Проверьте соединение.')),30000);
    const check=()=>{if(w.state==='activated'){clearTimeout(timeout);resolve()}else if(w.state==='redundant'){clearTimeout(timeout);reject(Error('Не удалось сохранить каталог.'))}};
    w.addEventListener('statechange',check);check();
  });
  if(!await caches.has('sn-arcade-shell-'+shellVersion))throw Error('Каталог пока не сохранён. Подключитесь к интернету.');
  const tetris=await installed('tetris');if(tetris&&!tetris.broken)await retireLegacy('tetris');
  return reg;
}
export async function download(id,progress=()=>{}){return lock(id,async()=>{
  const g=games.find(g=>g.id===id);if(!g)throw Error('Игра не найдена.');
  await setup();
  const old=await read(id),name=`sn-arcade-game-${id}-${g.version}`;
  const existing=await installed(id);if(existing&&!existing.broken&&existing.version===g.version){await retireLegacy(id);progress(1);return existing}
  const c=await caches.open(name);let size=0;
  try{
    for(const [i,f] of g.files.entries()){
      const url=new URL(ROOT+f.path,location.origin).href;
      const r=await fetch(url,{cache:'no-store',credentials:'same-origin'});
      if(!r.ok||r.redirected)throw Error('Файлы игры недоступны. Попробуйте позже.');
      const data=await r.arrayBuffer();
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
      if(hash!==f.sha256)throw Error('Игра обновилась на сервере. Обновите каталог и повторите скачивание.');
      await c.put(url,new Response(data,{headers:r.headers}));size+=data.byteLength;progress((i+1)/g.files.length);
    }
    const m={cache:name,version:g.version,files:g.files.map(f=>f.path),size,installedAt:new Date().toISOString()};
    await(await caches.open(META)).put(metaURL(id),new Response(JSON.stringify(m),{headers:{'Content-Type':'application/json'}}));
    await retireLegacy(id);
    if(old&&old.cache!==name)await caches.delete(old.cache);
    return m;
  }catch(e){if(!old||old.cache!==name)await caches.delete(name);throw e.name==='QuotaExceededError'?Error('Не хватает места. Удалите скачанные игры и повторите.'):e}
})}
export async function remove(id){return lock(id,async()=>{const old=await read(id);await(await caches.open(META)).delete(metaURL(id));if(old)await caches.delete(old.cache);if(id==='tetris')for(const name of await caches.keys())if(name.startsWith('sn-tetris-'))await caches.delete(name)})}
export async function gameOffline(id,button,status){
  try{
    await setup();
    // Preserve an explicitly existing v1/v2 Tetris download during migration.
    if(id==='tetris'&&(await caches.keys()).some(n=>n.startsWith('sn-tetris-'))){await download(id);for(const r of await navigator.serviceWorker.getRegistrations())if(r.scope===new URL(ROOT+'tetris/',location.origin).href)await r.unregister();for(const n of await caches.keys())if(n.startsWith('sn-tetris-'))await caches.delete(n)}
    const paint=async()=>{const m=await installed(id);const g=games.find(g=>g.id===id);status.textContent=m&&!m.broken?'Доступно без интернета':'Игра не скачана';button.textContent=m&&!m.broken?(m.version===g.version?'Скачано ✓':'Обновить игру'):'Скачать для офлайна';button.disabled=!!m&&!m.broken&&m.version===g.version};
    await paint();button.onclick=async()=>{button.disabled=true;try{await download(id,p=>button.textContent=`Скачивание ${Math.round(p*100)}%`);await paint()}catch(e){status.textContent=e.message;button.disabled=false;button.textContent='Повторить скачивание'}};
  }catch(e){status.textContent=e.message;button.disabled=true}
}
