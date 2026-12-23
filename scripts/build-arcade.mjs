import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../web/static/games/',import.meta.url));
const digest=data=>createHash('sha256').update(data).digest('hex');
const shared=['index.html','catalog.mjs','offline.mjs','arcade.css','common.mjs','play.mjs','tetris/icon.svg'];
const metadata=[['fleet','Ледовый рейд','⚓','Морской бой с сонаром и залпом. Против компьютера или вдвоём на одном экране.'],['tetris','Тетрис','◆','Линии, резервная фигура и три режима.'],['snake','Змейка','↗','Собирайте еду. Оставляйте место для манёвра.'],['merge','2048','2048','Соединяйте одинаковые числа и стройте большие.'],['mines','Сапёр','✦','Девять на девять. Десять мин. Только логика.'],['sudoku','Судоку','1 2 3','Заполняйте поле без повторений. Каждая задача с единственным решением.']];
const games=[];
for(const [id,name,symbol,description] of metadata){const files=[];for(const path of [id+'/index.html',id+'/game.mjs',id+'/engine.mjs',...(id==='fleet'?[id+'/style.css',id+'/art.mjs',id+'/icon.svg',id+'/sound.mjs']:id==='tetris'?[id+'/style.css']:[])]){const data=await readFile(root+path);files.push({path,size:data.length,sha256:digest(data)})}games.push({id,name,symbol,description,version:digest(JSON.stringify(files)).slice(0,12),files})}
let shellVersion=digest(Buffer.concat(await Promise.all(shared.map(p=>readFile(root+p))))+JSON.stringify(games)).slice(0,12);
await writeFile(root+'manifest.mjs',`export const shellVersion=${JSON.stringify(shellVersion)};\nexport const games=${JSON.stringify(games,null,2)};\n`);
const worker=`const ROOT='/static/games/',SHELL='sn-arcade-shell-${shellVersion}',META='sn-arcade-metadata-v1';
const FILES=${JSON.stringify([...shared,'manifest.mjs'].map(p=>'/static/games/'+p))};
function response(r,path){const mime=path.endsWith('.html')?'text/html; charset=utf-8':path.endsWith('.mjs')||path.endsWith('.js')?'text/javascript; charset=utf-8':path.endsWith('.css')?'text/css; charset=utf-8':path.endsWith('.svg')?'image/svg+xml':null;if(!mime)return r;const h=new Headers(r.headers);h.set('Content-Type',mime);for(const k of ['content-length','content-encoding','transfer-encoding'])h.delete(k);return new Response(r.body,{status:r.status,statusText:r.statusText,headers:h})}
self.addEventListener('install',e=>e.waitUntil((async()=>{const c=await caches.open(SHELL);for(const f of FILES){const r=await fetch(f,{cache:'reload'});if(!r.ok)throw Error('shell');await c.put(f,r)}await self.skipWaiting()})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{await self.clients.claim();const old=(await caches.keys()).filter(k=>k.startsWith('sn-arcade-shell-')&&k!==SHELL);for(const k of old.slice(0,-1))await caches.delete(k)})()));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||e.request.cache==='no-store'||e.request.cache==='reload'||u.origin!==location.origin||!u.pathname.startsWith(ROOT)||u.pathname.endsWith('/sw.js'))return;
e.respondWith((async()=>{let path=u.pathname;if(path.endsWith('/'))path+='index.html';const id=path.slice(ROOT.length).split('/')[0];const meta=await(await caches.open(META)).match(ROOT+'_installed/'+id);if(meta){const m=await meta.json();const hit=await(await caches.open(m.cache)).match(path);if(hit)return response(hit,path)}const shell=await caches.open(SHELL);const hit=await shell.match(path);if(hit)return response(hit,path);try{return await fetch(e.request)}catch{return new Response('Игра не скачана. Подключитесь к интернету и сохраните её в каталоге офлайн-игр.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}})())});\n`;
await writeFile(root+'sw.js',worker);
await writeFile(root+'tetris/sw.js',`// Compatibility for already installed Tetris v2 workers.\nimportScripts('/static/games/sw.js');\n`);
console.log('Arcade manifest:',games.map(g=>g.id+' '+g.version).join(', '));
