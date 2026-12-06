import {games,setup,installed,download,remove,bytes} from './offline.mjs';
const $=id=>document.getElementById(id);let onlySaved=false,busy=new Set();
function el(tag,cls,text){const e=document.createElement(tag);e.className=cls;if(text!==undefined)e.textContent=text;return e}
async function draw(){
  const states=await Promise.all(games.map(g=>installed(g.id)));$('storage').textContent=`Скачано: ${states.filter(Boolean).length} из ${games.length} · Файлы игр: ${bytes(states.reduce((n,m)=>n+(m?.size||0),0))}`;
  $('games').replaceChildren();
  games.forEach((g,i)=>{
    const m=states[i];if(onlySaved&&!m)return;
    const card=el('article','game-card '+g.id),art=el('a','game-art',g.symbol);art.href=`./${g.id}/index.html`;art.setAttribute('aria-label','Играть: '+g.name);card.append(art);
    const body=el('div','card-body'),title=el('h2','',g.name),desc=el('p','muted',g.description),state=el('p','download-state',m?(m.broken?'Нужно скачать заново':m.version===g.version?'✓ Готово для офлайна':'Доступно обновление'):`${bytes(g.files.reduce((n,f)=>n+f.size,0))} · Без интернета после скачивания`);
    const actions=el('div','card-actions'),play=el('a','primary','Играть');play.href=`./${g.id}/index.html`;actions.append(play);
    const d=el('button','',m&&!m.broken&&m.version===g.version?'Скачано ✓':m?'Обновить':'Скачать для офлайна');d.disabled=busy.has(g.id)||!!m&&!m.broken&&m.version===g.version;
    d.onclick=async()=>{busy.add(g.id);d.disabled=true;try{await download(g.id,p=>{d.textContent=`${Math.round(p*100)}%`;bar.value=p});$('notice').textContent=`${g.name}: можно играть без сети.`}catch(e){$('notice').textContent=e.message}finally{busy.delete(g.id);await draw()}};actions.append(d);
    const bar=el('progress','download-progress');bar.max=1;bar.value=m?1:0;bar.setAttribute('aria-label','Скачивание '+g.name);
    if(m){const del=el('button','text-button','Удалить файлы');del.disabled=busy.has(g.id);del.onclick=async()=>{try{await remove(g.id);await draw()}catch(e){$('notice').textContent=e.message}};actions.append(del)}
    body.append(title,desc,state,bar,actions);card.append(body);$('games').append(card);
  });
  if(!$('games').children.length)$('games').append(el('p','empty','Пока нет скачанных игр. Откройте «Все игры» и выберите любимую.'));
}
for(const [id,v] of [['all',false],['saved',true]])$(id).onclick=()=>{onlySaved=v;$('all').setAttribute('aria-pressed',String(!v));$('saved').setAttribute('aria-pressed',String(v));draw().catch(e=>$('notice').textContent=e.message)};
$('updates').onclick=async()=>{try{const r=await setup();await r.update();location.reload()}catch(e){$('notice').textContent=e.message}};
setup().then(draw).catch(e=>{$('notice').textContent=e.message;draw().catch(()=>{$('storage').textContent='Офлайн-хранилище недоступно.'})});
