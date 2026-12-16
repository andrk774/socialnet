const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),out=process.env.QA_OUTPUT||fs.mkdtempSync(path.join(require('os').tmpdir(),'socialnet-artist-'));
fs.mkdirSync(out,{recursive:true});
const artist='Тест & Ко / Music',tracks=Array.from({length:53},(_,i)=>({id:'artist-track-'+i,title:'Запись '+(i+1),artist,url:'/tone.wav',cover_url:'/cover.svg',duration_sec:60,in_my_music:true}));
let artistFailure=false,subscriptionFailure=false,emptyRequests=0;
const samples=8000*60,sound=Buffer.alloc(44+samples*2);sound.write('RIFF');sound.writeUInt32LE(sound.length-8,4);sound.write('WAVEfmt ',8);sound.writeUInt32LE(16,16);sound.writeUInt16LE(1,20);sound.writeUInt16LE(1,22);sound.writeUInt32LE(8000,24);sound.writeUInt32LE(16000,28);sound.writeUInt16LE(2,32);sound.writeUInt16LE(16,34);sound.write('data',36);sound.writeUInt32LE(samples*2,40);
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://local'),p=u.pathname;
 if(p==='/tone.wav'){res.setHeader('Content-Type','audio/wav');res.end(sound);return;}
 if(p==='/cover.svg'){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#2856a4"/><circle cx="150" cy="150" r="90" fill="#ef9e72"/><circle cx="150" cy="150" r="30" fill="#283151"/></svg>');return;}
 if(p.startsWith('/api/v1/')){
  if(p.startsWith('/api/v1/music/artist')&&!u.searchParams.get('name'))emptyRequests++;
  if(p==='/api/v1/music/artist/subscription'&&subscriptionFailure){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{code:'unavailable',message:'Подписки временно недоступны'}}));return;}
  let data={items:[],next_cursor:null};
  if(p==='/api/v1/users/1/music'||p==='/api/v1/music/catalog')data={items:tracks.slice(0,23),next_cursor:null};
  if(p==='/api/v1/music/preferences')data={genres:{},hidden:[],recent:[],subscriptions:[]};
  if(p==='/api/v1/music/artist/subscription')data={subscribed:false};
  if(p==='/api/v1/users/1/playlists')data={items:[{id:1,title:'Избранное',track_count:0}]};
  if(p==='/api/v1/music/artist'){
   if(artistFailure){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{code:'unavailable',message:'Временно недоступно'}}));return;}
   const offset=Number(u.searchParams.get('offset')),list=u.searchParams.get('name')===artist?tracks:[];
   data={items:list.slice(offset,offset+50),next_offset:offset+50<list.length?offset+50:null};
  }
  if(p.startsWith('/api/v1/tracks/'))data=tracks.find(t=>p.endsWith('/'+t.id))||{};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));return;
 }
 if(p==='/'||p==='/music'||p==='/music/artist'){
  res.setHeader('Content-Type','text/html');res.end('<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><style>body{padding:12px}#mount{max-width:1100px;margin:auto}</style><div id="mount"></div><script type="module">import {h,render} from "/static/vendor/preact/index.js";import {setMe} from "/static/app/session.js";import {MusicPage} from "/static/app/music.js";setMe({id:1,username:"qa",first_name:"QA",last_name:""});render(h(MusicPage,{userId:1}),document.getElementById("mount"));</script></html>');return;
 }
 const file=path.resolve(root,'.'+p.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--autoplay-policy=no-user-gesture-required']});
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto(base+'/music/artist');await page.getByRole('heading',{name:'Найдите исполнителя',exact:true}).waitFor();
  assert.equal(emptyRequests,0);assert(await page.getByRole('button',{name:'Открыть',exact:true}).isDisabled());
  await page.getByLabel('Имя исполнителя',{exact:true}).fill(artist);await page.getByRole('button',{name:'Открыть',exact:true}).click();await page.getByRole('heading',{name:artist,exact:true}).waitFor();assert.equal(emptyRequests,0);
  await page.goto(base+'/music');
  await page.getByRole('button',{name:'Моя музыка',exact:true}).click();
  await page.evaluate(async()=>{const {navigate}=await import('/static/app/router.js');navigate('/music')});
  const daily=page.getByRole('button').filter({hasText:'Плейлист дня'});
  await daily.click();const dialog=page.locator('dialog.music-selection');await dialog.waitFor();
  assert(await dialog.evaluate(e=>e.matches(':modal')));
  assert.equal(await dialog.locator('.music-tracks>li').count(),23);
  await dialog.getByRole('button',{name:'Слушать всё',exact:true}).click();
  await page.locator('.music-deck button[aria-label="Пауза"]').waitFor();
  for(const [width,theme] of [[1280,'light'],[390,'light'],[320,'dark']]){
   await page.setViewportSize({width,height:800});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   assert(await dialog.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   assert(await dialog.locator('.music-selection-body').evaluate(e=>e.scrollHeight>e.clientHeight));
   await page.screenshot({path:path.join(out,`selection-${width}-${theme}.png`)});
  }
  await dialog.getByRole('button',{name:'Добавить в плейлист: Запись 1',exact:true}).click();
  const addDialog=page.locator('dialog[aria-label="Добавление в плейлист"]');
  await addDialog.getByRole('button',{name:'Избранное',exact:true}).click();
  await addDialog.waitFor({state:'hidden'});
  assert(await dialog.evaluate(e=>e.matches(':modal')));
  await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
  assert(await daily.evaluate(e=>e===document.activeElement));
  assert.equal(await page.locator('.music-deck button[aria-label="Пауза"]').count(),1);
  await page.setViewportSize({width:1280,height:900});await daily.click();
  await page.mouse.click(1,1);await dialog.waitFor({state:'detached'});
  await page.locator('.deck-now .music-artist-link').click();
  await page.getByRole('heading',{name:artist,exact:true}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('name'),artist);
  assert.equal(await page.locator('.music-deck button[aria-label="Пауза"]').count(),1);
  await page.waitForFunction(()=>document.querySelectorAll('.artist-tracks .music-tracks>li').length===50);
  await page.getByRole('button',{name:'Показать ещё',exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('.artist-tracks .music-tracks>li').length===53);
  assert.equal(await page.getByRole('button',{name:'Показать ещё',exact:true}).count(),0);
  await page.locator('.artist-listen').click();await page.getByRole('button',{name:'Очередь воспроизведения',exact:true}).click();
  await page.getByRole('dialog',{name:'Очередь воспроизведения',exact:true}).waitFor();
  assert.equal(await page.locator('.deck-queue article').count(),53);await page.keyboard.press('Escape');
  await page.locator('.chat-dialog').waitFor({state:'detached'});
  for(const [width,theme] of [[1280,'light'],[390,'light'],[320,'dark']]){
   await page.setViewportSize({width,height:900});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   assert(await page.locator('.music-artist-page').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   await page.screenshot({path:path.join(out,`artist-${width}-${theme}.png`)});
  }
  await page.goBack();await daily.waitFor();await page.goForward();await page.locator('.artist-hero').waitFor();
  await page.reload();await page.getByRole('heading',{name:artist,exact:true}).waitFor();
  await page.getByRole('button',{name:'Открыть полноэкранный плеер',exact:true}).click();
  await page.locator('.deck-full .music-artist-link').click();assert.equal(await page.getByRole('dialog').count(),0);
  await page.goto(base+'/music/artist?name=Unknown');await page.getByText('Записей с этим именем пока нет.',{exact:false}).waitFor();
  assert(await page.locator('.artist-listen').isDisabled());
  artistFailure=true;await page.goto(base+'/music/artist?name='+encodeURIComponent(artist));
  await page.getByRole('button',{name:'Повторить',exact:true}).waitFor();artistFailure=false;
  await page.getByRole('button',{name:'Повторить',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.artist-tracks .music-tracks>li').length===50);
  subscriptionFailure=true;await page.goto(base+'/music/artist?name='+encodeURIComponent(artist));await page.getByRole('button',{name:'Повторить',exact:true}).waitFor();assert(await page.locator('.artist-follow').isDisabled());
  subscriptionFailure=false;await page.getByRole('button',{name:'Повторить',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('.artist-follow').disabled);
  await page.clock.install();await page.evaluate(()=>{const original=window.fetch;window.fetch=(url,init)=>String(url).includes('/music/artist?')?new Promise((_resolve,reject)=>{window.stalledStarted=true;if(init.signal.aborted)reject(init.signal.reason);else init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});}):original(url,init);});
  await page.evaluate(async()=>{const {navigate}=await import('/static/app/router.js');navigate('/music/artist?name=Stalled')});await page.waitForFunction(()=>window.stalledStarted);await page.clock.runFor(20001);await page.getByText('Загрузка заняла слишком много времени. Повторите попытку.',{exact:true}).waitFor();await page.getByRole('button',{name:'Повторить',exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS: bare artist picker without invalid requests, encoded search, subscription retry, stalled request deadline; 23-track modal, scrolling, nested playlist, Escape/backdrop/focus, uninterrupted audio, artist links, pagination, queue, Back/Forward/reload, empty/retry, 1280/390/320 light/dark.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
