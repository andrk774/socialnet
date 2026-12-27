const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),out=process.env.QA_OUTPUT||fs.mkdtempSync(path.join(require('os').tmpdir(),'socialnet-ui-'));
fs.mkdirSync(out,{recursive:true});
const tracks=[1,2,3].map(i=>({id:'track'+i,title:['Свет над городом','Медленный рассвет','Вечерний маршрут'][i-1],artist:'Тестовый звук',url:'/tone'+i+'.wav',cover_url:i===1?'/cover.svg':undefined,duration_sec:12,in_my_music:true}));
function wav(){const rate=8000,n=rate*12,b=Buffer.alloc(44+n*2);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);for(let i=0;i<n;i++)b.writeInt16LE(Math.round(Math.sin(i*440*2*Math.PI/rate)*500),44+i*2);return b}const sound=wav();
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://local').pathname;
 if(p==='/cover.svg'){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600"><rect width="600" height="600" fill="#d54b25"/><circle cx="300" cy="300" r="200" fill="#f0ad42"/><circle cx="300" cy="300" r="80" fill="#3e1b25"/></svg>');return}
 if(p.startsWith('/api/v1/')){let result={items:[],next_cursor:null};if(p==='/api/v1/users/1/music'||p==='/api/v1/music/catalog')result={items:tracks,next_cursor:null};if(p==='/api/v1/music/preferences')result={hidden:[],subscriptions:[],recent:[],genres:{}};if(p.startsWith('/api/v1/tracks/'))result=tracks.find(t=>p.endsWith('/'+t.id))||{};res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return}
 if(p.startsWith('/tone')){res.setHeader('Content-Type','audio/wav');res.setHeader('Accept-Ranges','bytes');const match=/bytes=(\d+)-(\d*)/.exec(req.headers.range||'');if(match){const start=+match[1],end=match[2]?+match[2]:sound.length-1;res.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+sound.length,'Content-Length':end-start+1});res.end(sound.subarray(start,end+1))}else res.end(sound);return}
 if(p==='/'){res.setHeader('Content-Type','text/html');res.end('<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><meta id="music-deck-styles"><meta id="music-animation-styles"><style>body{padding:16px}#mount{max-width:960px;margin:auto}</style><div id="mount"></div></html>');return}
 const file=path.resolve(root,'.'+p.replace(/^\/static/,''));if(!file.startsWith(path.resolve(root)+path.sep)){res.writeHead(403).end();return}try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--autoplay-policy=no-user-gesture-required']});const playerContext=await browser.newContext({hasTouch:true,viewport:{width:1200,height:950}});const page=await playerContext.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.addInitScript(()=>{
  window.coverTransitions=0;
  const animate=Element.prototype.animate;
  Element.prototype.animate=function(frames,options) {
    if(options?.id==='sn-music' && this.matches('.deck-cover'))window.coverTransitions++;
    return animate.call(this,frames,options);
  };
});
const base='http://127.0.0.1:'+server.address().port;
async function mount(){await page.goto(base);await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {setMe}=await import('/static/app/session.js');setMe({id:1,username:'qa',first_name:'QA',last_name:''});const {MusicPage}=await import('/static/app/music.js');render(h(MusicPage,{userId:1}),document.getElementById('mount'))})}
try{
await mount();await page.locator('.discovery-card').filter({hasText:'Микс по артисту'}).first().click();
await page.locator('.music-selection-close').waitFor();await page.setViewportSize({width:390,height:900});
await page.locator('.music-selection').scrollIntoViewIfNeeded();await page.screenshot({animations:'disabled',path:out+'/music-selection-mobile.png'});
assert(await page.locator('.music-selection').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
await page.getByRole('button',{name:'Слушать всё',exact:true}).click();await page.getByRole('button',{name:'Пауза',exact:true}).waitFor();
await page.getByRole('button',{name:'Закрыть подборку',exact:true}).click();await page.locator('.music-selection').waitFor({state:'detached'});await page.getByRole('button',{name:'Пауза',exact:true}).click();
await page.evaluate(()=>localStorage.clear());await page.setViewportSize({width:1200,height:950});
await mount();await page.getByRole('button',{name:'Моя музыка',exact:true}).click();await page.getByRole('button',{name:'Слушать: Тестовый звук — Свет над городом',exact:true}).click();await page.getByRole('button',{name:'Пауза',exact:true}).waitFor();await page.getByRole('button',{name:'Пауза',exact:true}).click();
await page.waitForFunction(()=>window.coverTransitions>0);
assert.equal(await page.getByRole('combobox',{name:'Анимация плеера'}).count(),0);
assert.equal(await page.locator('.music-deck .music-visualizer').getAttribute('data-style'),'wave');
await page.getByRole('button',{name:'Ещё в плеере',exact:true}).click();await page.getByRole('button',{name:'Анимация',exact:true}).click();
for(const [style,name] of [['line','Обычная линия'],['wave','Синусоидальная волна'],['spectrum','Звуковой спектр'],['glow','Светящийся ползунок'],['gradient','Градиентная полоса'],['pulse','Импульсная волна']]){await page.getByRole('button',{name,exact:true}).click();assert.equal(await page.locator('.music-deck .music-visualizer').getAttribute('data-style'),style)}
await page.getByRole('button',{name:'Синусоидальная волна',exact:true}).click();
assert.equal(await page.locator('.animation-preview .music-visualizer-art').count(),6);
assert.notEqual(await page.locator('.animation-preview[data-style="wave"] path').first().getAttribute('d'),await page.locator('.animation-preview[data-style="pulse"] path').first().getAttribute('d'));
const marker=page.getByRole('checkbox',{name:'Метка перемотки на волне и спектре'});
await marker.uncheck();
assert.equal(await page.locator('.animation-preview[data-style="wave"] .timeline-thumb').count(),0);
assert.equal(await page.locator('.animation-preview[data-style="line"] .timeline-thumb').count(),1);
assert.equal(await page.evaluate(()=>localStorage.getItem('sn-player-marker')),'off');
const peer=await page.context().newPage();
await peer.goto(page.url());
await peer.evaluate(()=>localStorage.setItem('sn-player-marker','on'));
await page.waitForFunction(()=>document.querySelector('.animation-preview[data-style="spectrum"] .timeline-thumb')!==null);
await peer.close();
await page.screenshot({animations:'disabled',path:out+'/music-animation-menu.png'});
await page.setViewportSize({width:390,height:900});await page.screenshot({animations:'disabled',path:out+'/music-animation-mobile.png'});
assert(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.animation-preview[data-style="wave"] .wave-fill').evaluate(e=>getComputedStyle(e).animationName),'none');await page.emulateMedia({reducedMotion:'no-preference'});
await page.setViewportSize({width:1200,height:950});await page.keyboard.press('Escape');
{
 const openLyrics=async()=>{
  await page.getByRole('button',{name:'Ещё в плеере',exact:true}).click();
  await page.getByRole('button',{name:'Текст песни',exact:true}).click();
 };
 const dialog=page.getByRole('dialog',{name:'Текст песни'});
 const bar=dialog.locator('.music-visualizer');
 const knob=dialog.getByRole('slider',{name:'Позиция воспроизведения'});
 const style=dialog.getByRole('combobox',{name:'Анимация плеера'});
 const url='**/api/v1/tracks/track1/lyrics';
 await page.route(url,r=>r.fulfill({json:{can_edit:true,text:'Строка для проверки\n'.repeat(65)}}));
 await page.setViewportSize({width:360,height:760});
 await openLyrics();
 await dialog.locator('.music-lyrics').waitFor({timeout:4000});
 assert.equal(await knob.count(),1,'Missing seek bar inside lyrics dialog');
 assert.equal(await style.inputValue(),'wave');
 await knob.fill('0');
 assert.equal(await dialog.locator('.deck-elapsed').textContent(),'0:00');
 await knob.fill('4.2');
 await page.waitForFunction(()=>document.querySelector('dialog .deck-elapsed')?.textContent==='0:04');
 assert.equal(await dialog.locator('.deck-remaining').textContent(),'−0:08');
 assert.equal(await bar.getAttribute('data-playing'),'false');
 await dialog.getByRole('button',{name:'Воспроизвести',exact:true}).click();
 await dialog.locator('.music-visualizer[data-playing=true]').waitFor();
 for(const key of ['wave','spectrum','pulse','glow','gradient','line','pulse']){
  await style.selectOption(key);
  assert.equal(await bar.getAttribute('data-style'),key);
  assert.equal(await page.locator('.music-deck .music-visualizer').getAttribute('data-style'),key);
  assert.equal(await bar.evaluate(el=>el.getAnimations({subtree:true}).some(a=>a.playState==='running')),key!=='line');
 }
 await dialog.getByRole('button',{name:'Пауза',exact:true}).click();
 await dialog.locator('.music-visualizer[data-playing=false]').waitFor();
 assert(await bar.evaluate(el=>el.getAnimations({subtree:true}).every(a=>a.playState==='paused')));
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await bar.evaluate(el=>el.getAnimations({subtree:true}).length),0);
 await page.emulateMedia({reducedMotion:'no-preference'});
 for(const width of [320,390,768,1200]){
  await page.setViewportSize({width,height:720});
  assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert(await knob.evaluate(e=>e.getBoundingClientRect().bottom<innerHeight));
 }
 await page.setViewportSize({width:390,height:850});
 const scroll=dialog.locator('.deck-lyrics-scroll:visible');
 await scroll.evaluate(el=>el.scrollTop=80);
 await style.selectOption('spectrum');
 assert.equal(await scroll.evaluate(el=>el.scrollTop),80);
 await dialog.getByRole('button',{name:'Редактировать текст'}).click();
 await dialog.locator('textarea').fill('Локальный черновик');
 await style.selectOption('gradient');
 const tabs=page.getByRole('group',{name:'Нижняя панель'});
 const beforeTab=await knob.inputValue();
 await tabs.getByRole('button',{name:/Очередь/}).click();
 assert.equal(await page.locator('dialog .deck-queue article').count(),3);
 assert.equal(await page.locator('dialog .music-visualizer select').inputValue(),'gradient');
 await tabs.getByRole('button',{name:'Текст',exact:true}).click();
 assert.equal(await knob.inputValue(),beforeTab);
 assert.equal(await dialog.locator('textarea').inputValue(),'Локальный черновик');
 await page.keyboard.press('Escape');
 await openLyrics();
 assert.equal(await style.inputValue(),'gradient');
 await style.selectOption('wave');
 await page.screenshot({path:out+'/music-lyrics-slider.png'});
 await page.keyboard.press('Escape');
 await page.unroute(url);
 await page.setViewportSize({width:1200,height:950});
 console.log('PASS: lyrics seek, style, timings, draft, motion, four widths.');
}
{
 const full=page.getByRole('dialog');
 const rail=full.locator('.cover-carousel');
 const active=rail.locator('.cc-current');
 await page.setViewportSize({width:390,height:850});
 await page.getByRole('button',{name:'Открыть полноэкранный плеер'}).click();
 await rail.waitFor({state:"visible",timeout:4500});
 assert.equal(await rail.count(),1,'Full player should render a cover carousel');
 assert.equal(await rail.locator('.cc-prev').count(),0);
 await rail.locator('.cc-next button').click();
 await full.locator('.deck-full>h2').filter({hasText:'Медленный рассвет'}).waitFor({timeout:3500});
 for(const width of [320,390,1200]){
  await page.setViewportSize({width,height:850});
  await rail.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
  const bounds=await rail.boundingBox(), cover=await active.boundingBox();
  assert(Math.abs(cover.width/bounds.width-.705)<.012);
  for(const name of ['cc-prev','cc-next']){
   const side=await rail.locator('.'+name).boundingBox();
   const visible=Math.min(bounds.x+bounds.width,side.x+side.width)-Math.max(side.x,bounds.x);
   assert(Math.abs(visible/bounds.width-.09)<.015,'Incorrect visible fraction on '+name);
   assert(Math.abs(side.height/cover.height-.86)<.02);
   const hit=await rail.locator('.'+name+' button').boundingBox();
   assert(hit.x>=bounds.x-1&&hit.x+hit.width<=bounds.x+bounds.width+1,'Cover button outside viewport');
  }
  assert(await full.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 }
 await page.setViewportSize({width:390,height:850});
 await page.screenshot({path:out+'/music-neighbours.png'});
 const next=full.getByRole('button',{name:'Следующий трек',exact:true});
 const prev=full.getByRole('button',{name:'Предыдущий трек',exact:true});
 await next.click();
 await full.locator('.deck-full>h2').filter({hasText:'Вечерний маршрут'}).waitFor({timeout:3500});
 assert.equal(await rail.locator('.cc-next').count(),0);
 await prev.click();
 await full.locator('.deck-full>h2').filter({hasText:'Медленный рассвет'}).waitFor({timeout:3500});
 assert.match(await page.locator('.deck-track-open').innerText(),/Медленный рассвет/);
 await rail.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
 const box=await active.boundingBox(), x=box.x+box.width/2, y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+112,y,{steps:6});await page.mouse.up();
 await full.locator('.deck-full>h2').filter({hasText:'Свет над городом'}).waitFor({timeout:3500});
 assert.match(await page.locator('.deck-track-open').innerText(),/Свет над городом/);
 await rail.getByRole('button',{name:'Увеличить обложку'}).click();
 await rail.getByRole('button',{name:'Уменьшить обложку'}).click();
 // Chrome implicitly captures touch on the art before the carousel takes ownership.
 const cdp=await page.context().newCDPSession(page);
 const swipe=async direction=>{
  await rail.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))));
  const r=await active.boundingBox();
  for(let n=0;n<=7;n++){
   await cdp.send('Input.dispatchTouchEvent',{type:n?'touchMove':'touchStart',
    touchPoints:[{x:r.x+r.width/2+direction*n*15,y:r.y+r.height/2}]});
  }
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 await swipe(-1);
 await full.locator('.deck-full>h2').filter({hasText:'Медленный рассвет'}).waitFor({timeout:3500});
 await swipe(1);
 await full.locator('.deck-full>h2').filter({hasText:'Свет над городом'}).waitFor({timeout:3500});
 await cdp.detach();
 await full.getByRole('combobox',{name:'Анимация плеера'}).selectOption('pulse');
 await full.getByRole('button',{name:'Текст',exact:true}).click();
 assert.equal(await full.getByRole('combobox').inputValue(),'pulse');
 await full.getByRole('button',{name:/Очередь ·/}).click();
 assert.match(await full.locator('.deck-queue .current').innerText(),/Свет над городом/);
 await full.getByRole('combobox').selectOption('wave');
 await full.getByRole('button',{name:'Пауза',exact:true}).click();
 await page.keyboard.press('Escape');
 await page.setViewportSize({width:1200,height:950});
 console.log('PASS: cover edges, proportions, neighbour tap, swipe, zoom and queue boundaries.');
}

await page.getByRole('slider',{name:'Позиция воспроизведения'}).fill('4.2');await page.getByRole('slider',{name:'Позиция воспроизведения'}).dispatchEvent('input');
await page.getByRole('button',{name:'Повтор выключен'}).click();await page.getByRole('button',{name:'Повтор всей очереди'}).waitFor();
await page.getByRole('button',{name:'Очередь воспроизведения'}).click();assert.equal(await page.locator('.deck-queue article').count(),3);const filter=page.getByLabel('Поиск в очереди');
await filter.fill('  РАССВЕТ ');
await page.locator('.deck-queue article[data-position="1"]').waitFor();
assert.equal(await page.locator('.deck-queue article').count(),1);
await filter.fill('неизвестный трек');
await page.waitForFunction(()=>!document.querySelector('.deck-queue article'));
await page.getByRole('button',{name:'К текущему',exact:true}).click();
await page.locator('.deck-queue .current').waitFor();
assert.equal(await page.locator('.deck-queue article').count(),3);
await page.getByRole('button',{name:'Поднять трек 3'}).click();assert.match(await page.locator('.deck-queue article').nth(1).innerText(),/Вечерний маршрут/);await page.getByRole('button',{name:'Убрать из очереди трек 3'}).click();assert.equal(await page.locator('.deck-queue article').count(),2);await page.screenshot({animations:'disabled',path:out+'/music-queue-desktop.png'});await page.keyboard.press('Escape');
await page.getByRole('button',{name:'Вперемешку',exact:true}).click();assert.equal(await page.getByRole('button',{name:'Вперемешку',exact:true}).getAttribute('aria-pressed'),'true');
await page.getByRole('button',{name:'Настройки плеера'}).click();await page.getByLabel('Таймер сна',{exact:true}).selectOption('15');await page.getByLabel('Плавный переход',{exact:true}).selectOption('4');await page.getByRole('button',{name:'Эквалайзер: выключен'}).click();await page.getByRole('slider',{name:'Низкие',exact:true}).fill('3');await page.getByRole('slider',{name:'Низкие',exact:true}).dispatchEvent('input');await page.screenshot({animations:'disabled',path:out+'/music-settings-desktop.png'});await page.keyboard.press('Escape');
await page.getByRole('button',{name:'Ещё в плеере',exact:true}).click();
for(const name of ['На телевизор','Микс по треку','Добавить в плейлист','Скачать и сохранить офлайн','Поделиться треком','Треки исполнителя','Очередь воспроизведения','Настройки воспроизведения','Анимация'])await page.getByRole('dialog').getByRole('button',{name,exact:true}).waitFor();
await page.getByRole('button',{name:'Поделиться треком',exact:true}).click();assert.match(await page.getByLabel('Ссылка на трек').inputValue(),/\/music\?track=track1$/);await page.keyboard.press('Escape');
await page.getByRole('button',{name:'Ещё в плеере',exact:true}).click();await page.getByRole('button',{name:'Скачать и сохранить офлайн'}).click();await page.getByRole('button',{name:'Сохранить офлайн',exact:true}).click();await page.getByRole('button',{name:'Удалить офлайн',exact:true}).waitFor();await page.keyboard.press('Escape');
await page.getByRole('button',{name:'Открыть полноэкранный плеер'}).click();
await page.waitForFunction(()=>document.querySelector('.deck-large-cover img')?.naturalWidth>0);
assert.equal(await page.locator('.deck-large-cover img').evaluate(e=>getComputedStyle(e).objectFit),'contain');
await page.waitForFunction(()=>{const r=document.querySelector('.deck-large-cover').getBoundingClientRect();return Math.abs(r.width-r.height)<1&&r.width>=320});
assert.equal(await page.locator('.deck-art-backdrop').getAttribute('src'),await page.locator('.deck-large-cover img').getAttribute('src'));
await page.getByRole('dialog').getByRole('button',{name:'Следующий трек',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.deck-art-backdrop'));assert.equal(await page.locator('.deck-large-cover .deck-art-placeholder').count(),1);
await page.getByRole('dialog').getByRole('button',{name:'Предыдущий трек',exact:true}).click();await page.locator('.deck-large-cover img').waitFor();await page.getByRole('dialog').getByRole('button',{name:'Пауза',exact:true}).click();await page.getByRole('dialog').getByRole('slider',{name:'Позиция воспроизведения'}).fill('4.2');await page.getByRole('dialog').getByRole('slider',{name:'Позиция воспроизведения'}).dispatchEvent('input');await page.keyboard.press('Escape');
for(const [width,theme] of [[1200,'light'],[390,'light'],[390,'dark']]){await page.setViewportSize({width,height:950});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);await page.getByRole('button',{name:'Открыть полноэкранный плеер'}).click();await page.getByRole('dialog').waitFor({state:'visible'});await page.screenshot({animations:'disabled',path:out+'/music-full-'+width+'-'+theme+'.png'});assert(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));await page.keyboard.press('Escape');assert(await page.locator('.music-deck').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth}));}
await page.getByRole('button',{name:'Воспроизвести',exact:true}).click();await page.waitForTimeout(800);await page.getByRole('button',{name:'Пауза',exact:true}).click();await page.waitForFunction(()=>Math.abs(JSON.parse(localStorage.getItem('sn-player-state-1')).elapsed-Number(document.querySelector('input[aria-label="Позиция воспроизведения"]').value))<.2);const saved=JSON.parse(await page.evaluate(()=>localStorage.getItem('sn-player-state-1')));assert(saved.elapsed>=4);assert.equal(saved.ids.length,2);assert.equal(saved.repeat,'queue');
await mount();await page.getByText('Очередь восстановлена. Нажмите воспроизведение, чтобы продолжить.').waitFor();await page.getByRole('button',{name:'Воспроизвести',exact:true}).waitFor();await page.waitForTimeout(500);console.log('RESTORE',saved.elapsed,await page.getByRole('slider',{name:'Позиция воспроизведения'}).inputValue(),await page.evaluate(()=>localStorage.getItem('sn-player-state-1')));assert(Math.abs(Number(await page.getByRole('slider',{name:'Позиция воспроизведения'}).inputValue())-saved.elapsed)<.5);
const transfer=page.getByRole('button',{name:'Перенос из других сервисов',exact:true});
assert.equal(await transfer.evaluate(e=>e.previousElementSibling.getAttribute('aria-label')),'Настройки плеера');
assert.equal(await transfer.evaluate(e=>e.nextElementSibling.getAttribute('aria-label')),'Ещё в плеере');
await transfer.click();await page.locator('#music-transfer-dialog').waitFor();assert.equal(await page.locator('#music-transfer-dialog').evaluate(e=>e.matches(':modal')),true);
await page.locator('#music-transfer-dialog').getByText('Импорт музыки и обложек из файлов',{exact:true}).waitFor();
assert(await page.locator('.deck-transport .deck-glyph').first().evaluate(e=>e.getBoundingClientRect().width>=20));
await page.locator('#music-transfer-dialog').getByRole('button',{name:'Закрыть окно',exact:true}).click();await page.locator('#music-transfer-dialog').waitFor({state:'hidden'});
assert.equal(await page.locator('.music-deck').evaluate(e=>getComputedStyle(e).position),'relative');
await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
assert(await page.locator('.music-deck').evaluate(e=>e.getBoundingClientRect().bottom<=0));
await page.evaluate(()=>window.scrollTo(0,0));
assert.deepEqual(errors,[]);
console.log('PASS: six animations, queue reorder/remove/shuffle, queue repeat, seek, timer/EQ/crossfade controls, fullscreen desktop/mobile/dark, position restored paused.');
// Exercise real audio engine with short generated audio, avoiding any external media.
const engineResult=await page.evaluate(async()=>{
 const {MusicEngine}=await import('/static/app/musicengine.js');const e=new MusicEngine();const t=n=>({id:'engine'+n,url:'/tone'+n+'.wav',title:'Tone',artist:'QA',duration_sec:12});let transitions=0;
 e.configure(t(2),()=>{transitions++;e.begin(t(2),true)},1,2,false);e.begin(t(1),true);
 await new Promise(r=>setTimeout(r,500));e.seek(10.2);await new Promise(r=>setTimeout(r,600));const overlap=!!e.incoming&&e.incoming.audio.volume>0&&e.current.audio.volume<1;
 await new Promise(r=>setTimeout(r,1800));const adopted=e.current?.track.id==='engine2'&&e.current.audio.currentTime>1;
 e.setEQ(true,[3,0,-2]);const eq=e.current.filters.length===3&&e.current.filters[0].gain.value===3;
 const leveling=e.setLeveling(true)&&e.current.compressor.ratio.value===3&&!e.setLeveling(false);
 e.setSleep(-1);e.seek(11.6);
 await new Promise(r=>setTimeout(r,1050));
 const endPause=e.current.audio.paused&&e.sleepUntil===0&&!e.incoming&&transitions===1;
 e.seek(0);e.toggle();await new Promise(r=>setTimeout(r,200));
 e.setSleep(.001);await new Promise(r=>setTimeout(r,500));const sleep=e.current.audio.paused&&e.state.message.includes('Таймер');e.destroy();return{overlap,adopted,eq,leveling,endPause,sleep,transitions,clean:e.current===null&&e.incoming===null}
});assert.deepEqual(engineResult,{overlap:true,adopted:true,eq:true,leveling:true,endPause:true,sleep:true,transitions:1,clean:true});console.log('PASS: real audio crossfade overlap/adoption, EQ filters, sleep deadline and resource cleanup.');
// Track 1 was saved in the deck. Add another copy for this account and one
// for a different account, then test actual playback with networking disabled.
await page.goto(base);
await page.route('**/api/v1/tracks/track1/lyrics',route=>route.fulfill({json:{
 text:"First\nSecond",cues:[{ms:1500,line:"First"},{ms:4000,line:"Second"}],can_edit:true
}}));
await page.evaluate(async tracks=>{
 const {h,render}=await import('/static/vendor/preact/index.js');
 const {MusicDownloads,OfflineMusic}=await import('/static/app/offlinemusic.js');
 render(h('div',{},h('aside',{id:'extra'},h(MusicDownloads,{userId:1,track:tracks[1]})),
   h('aside',{id:'other'},h(MusicDownloads,{userId:2,track:tracks[2]})),
   h(OfflineMusic,{userId:1})), document.getElementById('mount'));
},tracks);
for(const scope of ['#other','#extra']){
 await page.locator(scope).getByText('Сохранить офлайн',{exact:true}).click();
 await page.locator(scope).getByText('Удалить офлайн',{exact:true}).waitFor();
}
await page.getByText('Музыка офлайн · 2',{exact:true}).waitFor();
assert.equal(await page.locator('.offline-music-row').count(),2);
await page.getByRole('button',{name:/^Слушать всё/}).click();
const player=page.locator('.offline-music-player');
await player.getByText('Текст песни',{exact:true}).click();
await player.getByText('Сохранить текст офлайн',{exact:true}).click();
await player.getByText('Second',{exact:true}).waitFor();
await page.context().setOffline(true);
await player.locator('audio').evaluate(el=>el.currentTime=11.7);
await player.getByText(/Медленный рассвет/).waitFor();
await page.waitForFunction(()=>document.querySelector('.offline-music-player audio')?.currentTime>0);
await player.getByText('Предыдущий',{exact:true}).click();
await player.getByText('Текст песни · сохранён',{exact:true}).click();
await player.locator('audio').evaluate(el=>el.pause());
await player.getByText('Second',{exact:true}).click();
assert.equal(await player.locator('audio').evaluate(el=>el.currentTime),4);
await page.locator('.offline-music-row').first().getByText('Удалить офлайн',{exact:true}).click();
await page.getByText('Музыка офлайн · 1',{exact:true}).waitFor();
assert.equal(await player.count(),0);
assert.deepEqual(await page.evaluate(async()=>Promise.all(['1','2'].map(async id=>{
 const cache=await caches.open('sn-offline-music-'+id);
 return (await cache.keys()).map(k=>new URL(k.url).pathname);
}))),[['/offline/music/track2'],['/offline/music/track3']]);
await page.context().setOffline(false);
assert.deepEqual(errors,[]);
console.log('PASS: offline audio queue, timed lyrics, copy deletion and per-account isolation.');
// Host actions retain the same device lease while reopening a vote.
await page.goto(base);
const saves=[];
await page.route('**/api/v1/music/listen',route=>{
 if(route.request().method()==="GET")return route.fulfill({json:{friends:[],state:null}});
 saves.push(route.request().postDataJSON());
 return route.fulfill({json:{revision:'r'+saves.length}});
});
await page.route('**/api/v1/music/listen/1/votes',route=>route.fulfill({json:{
 round:"first",track_id:tracks[0].id,options:tracks.slice(1).map(t=>({...t,mine:false,votes:0}))
}}));
await page.evaluate(async tracks=>{
 const {h,render}=await import('/static/vendor/preact/index.js');
 const {ListenControls}=await import('/static/app/listen.js');
 render(h(ListenControls,{owner:1,queue:tracks,position:0,audio:{current:new Audio()},active:true,
  autoAllowed:false,promote:()=>{},restore:()=>{}}),document.getElementById('mount'));
},tracks);
await page.getByRole('button',{name:/Слушать вместе/}).click();
await page.getByText('Включить для друзей',{exact:true}).click();
const live=page.getByRole('button',{name:'В эфире для друзей',exact:true});
await live.click();
await page.getByText('Новое голосование',{exact:true}).click();
await page.getByText('Начать голосование',{exact:true}).click();
await live.click();
await page.getByText('Следующий трек · голосование',{exact:true}).waitFor();
await page.getByText('Закрыть голосование и продолжить эфир',{exact:true}).click();
await live.click();
await page.getByText('Отключить синхронизацию',{exact:true}).click();
await page.getByRole('button',{name:/Слушать вместе/}).waitFor();
for(let i=1;i<saves.length;i++)assert.equal(saves[i].revision,'r'+i);
assert.deepEqual(saves.find(s=>s.poll)?.poll,['track2','track3']);
assert.equal(saves.at(-2).sharing,true);
assert.equal(saves.at(-2).poll,undefined);
assert.equal(saves.at(-1).sharing,false);
assert.deepEqual(errors,[]);
console.log('PASS: host opens and closes a ballot without ending the room or taking over another device.');
}catch(error){
  await page.screenshot({path:path.join(out,'failure.png'),timeout:2500}).catch(()=>{});
  throw error;
 }finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
