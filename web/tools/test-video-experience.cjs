const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../static'),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'mango-video-qa-'));
const id='11111111-1111-4111-8111-111111111111',author={id:1,username:'qa_author',first_name:'Анна',last_name:'Тестовая',avatar_url:null};
const publication={id:1,author,text:'Описание проверочного видео',created_at:'2026-12-11T12:00:00Z',photos:[],tracks:[],videos:[],documents:[],routes:[],poll:null,audience:'everyone',bookmarked:false,likes_count:2,comments_count:1,my_reaction:null,reactions:{like:2}};
const comment={id:7,post_id:1,author,text:'Проверочный комментарий',created_at:publication.created_at,photos:[],tracks:[],videos:[],documents:[],sticker:'',likes_count:1,my_reaction:null,replies_count:0};
let gets=0,requests=[],counter={kind:'post',target:'1',actual:12,adjustment:0,displayed:12,revision:0},conflict=false;
const captions='WEBVTT\n\n00:00:00.000 --> 00:00:10.000\nПроверка автоматических субтитров\n';
const video={id,title:'Проверка видео',description:'Описание видео. '.repeat(25),views:12,created_at:publication.created_at,qualities:['360p','720p'],audience:'everyone',mp4_url:`/video/${id}/720p.mp4`,mp4_sources:{'360p':`/video/${id}/360p.mp4`,'720p':`/video/${id}/720p.mp4`}};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost'),p=u.pathname;
 if(p==='/'){gets=0;res.setHeader('Content-Type','text/html');return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/social-polish.css"><style>body{margin:0}main.content{max-width:1000px;margin:auto;padding:16px;box-sizing:border-box}.video-stage video{width:100%}</style><main class="content"><div id="player"></div><div id="details"></div><div id="counter"></div></main><script type="module">import{h,render}from'/vendor/preact/index.js';import{Video}from'/app/posts.js';import{VideoDetails}from'/app/videodetails.js';import{ViewCountsAdmin}from'/app/viewcounts.js';import{setMe}from'/app/session.js';setMe(${JSON.stringify(author)});render(h(Video,{src:'/video/${id}/master.m3u8',mp4:'/video/${id}/720p.mp4',poster:'',title:''}),document.getElementById('player'));render(h(VideoDetails,{id:'${id}',saved:false,saving:false,onSave(){}}),document.getElementById('details'));render(h(ViewCountsAdmin),document.getElementById('counter'))</script>`)}
 if(p.startsWith('/api/v1/')){
  let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):null;requests.push([req.method,p,body]);res.setHeader('Content-Type','application/json');const send=value=>res.end(JSON.stringify(value));
  if(p.endsWith('/experience')){gets++;return send({video,publication,position:0,can_edit:true,caption_status:gets>2?'ready':'queued',captions:gets>2?captions:''})}
  if(p==='/api/v1/posts/1/comments')return send({items:[comment],next_cursor:null});
  if(p==='/api/v1/comments/7/reactions')return send({items:[{user:author,reaction:'like'}],next_cursor:null});
  if(p==='/api/v1/posts/1/reactions')return send({items:[{user:author,reaction:'like'}],next_cursor:null});
  if(p==='/api/v1/admin/view-counts/post/1'){if(req.method==='PUT'){if(conflict){res.statusCode=409;return send({error:{code:'revision_conflict',message:'Счётчик изменён другим сотрудником'}})}counter={...counter,adjustment:body.adjustment,revision:counter.revision+1,displayed:Math.max(0,counter.actual+body.adjustment)}}return send(counter)}
  if(p.endsWith('/progress')||p.endsWith('/captions'))return send({ok:true});
  if(p==='/api/v1/reactions/custom'||p==='/api/v1/stickers')return send({items:[],next_cursor:null});
  return send({items:[],next_cursor:null});
 }
 if(p.endsWith('.mp4')){const file=path.join(tmp,path.basename(p)),size=fs.statSync(file).size,range=req.headers.range?.match(/bytes=(\d+)-(\d*)/);res.setHeader('Content-Type','video/mp4');res.setHeader('Accept-Ranges','bytes');if(range){const start=+range[1],end=range[2]?Math.min(+range[2],size-1):size-1;res.writeHead(206,{'Content-Range':`bytes ${start}-${end}/${size}`,'Content-Length':end-start+1});return fs.createReadStream(file,{start,end}).pipe(res)}res.setHeader('Content-Length',size);return fs.createReadStream(file).pipe(res)}
 const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()};res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');fs.createReadStream(file).pipe(res);
});
(async()=>{
 for(const height of [360,720])execFileSync(process.env.FFMPEG_EXE||'ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i',`color=c=0x18384d:s=${height*16/9}x${height}:r=15`,'-t','12','-an','-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-movflags','+faststart',path.join(tmp,height+'p.mp4')]);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 for(const width of [1440,390,320]){
  await page.setViewportSize({width,height:1000});await page.goto('http://127.0.0.1:'+server.address().port);const player=page.locator('#player'),el=player.locator('video');
  await player.getByRole('button',{name:'Настройки видео',exact:true}).click();const popup=player.getByRole('dialog',{name:'Настройки видео',exact:true});
  await popup.evaluate(e=>Promise.all(e.getAnimations().map(a=>a.finished)));
  assert(await popup.evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight}),'settings overflow '+JSON.stringify({width,bounds:await popup.boundingBox()}));
  assert(await player.getByLabel('Звуковая дорожка',{exact:true}).isDisabled());
  assert.equal(await player.getByRole('button',{name:'Воспроизвести',exact:true}).evaluate(e=>getComputedStyle(e).color),'rgb(255, 255, 255)');
  await el.evaluate(v=>{v.muted=true;v.preload='auto';v.load()});await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
  await el.evaluate(v=>{v.currentTime=4});await page.waitForFunction(()=>!document.querySelector('video').seeking);
  await player.getByLabel('Качество видео',{exact:true}).selectOption('360p');await page.waitForFunction(()=>{const v=document.querySelector('video');return v.videoHeight===360&&v.readyState>=2&&!v.seeking});
  assert(await el.evaluate(v=>v.paused&&Math.abs(v.currentTime-4)<.3));
  await player.getByLabel('Скорость видео',{exact:true}).selectOption('1.5');assert.equal(await el.evaluate(v=>v.playbackRate),1.5);
  await el.evaluate(v=>v.play());const at=await el.evaluate(v=>v.currentTime);
  await player.getByLabel('Качество видео',{exact:true}).selectOption('720p');await page.waitForFunction(()=>{const v=document.querySelector('video');return v.videoHeight===720&&!v.paused&&v.readyState>=2&&!v.seeking});assert(await el.evaluate((v,at)=>v.currentTime>=at-.3,at));await el.evaluate(v=>v.pause());
  await page.waitForFunction(()=>document.querySelector('#player .video-caption-status')?.textContent.includes('созданы автоматически'),{},{timeout:12000});
  await player.getByLabel('Показ субтитров',{exact:true}).selectOption('off');await player.getByLabel('Качество видео',{exact:true}).selectOption('360p');
  await page.waitForFunction(()=>document.querySelector('video').videoHeight===360);assert(await el.evaluate(v=>[...v.textTracks].every(t=>t.mode==='disabled')));
  await player.getByLabel('Показ субтитров',{exact:true}).selectOption('on');await page.waitForFunction(()=>[...document.querySelector('video').textTracks].some(t=>t.mode==='showing'));
  await page.keyboard.press('Escape');assert.equal(await player.getByRole('button',{name:'Настройки видео',exact:true}).getAttribute('aria-expanded'),'false');
  await page.locator('#comment-7').getByRole('button',{name:'Кто поставил реакцию: 1',exact:true}).click();const list=page.getByRole('dialog',{name:'Реакции на комментарий'});await list.getByRole('link',{name:'Анна Тестовая'}).waitFor();await list.getByRole('button',{name:'Закрыть список'}).click();
  assert(!requests.some(([m,p])=>m!=='GET'&&p==='/api/v1/comments/7/reactions'),'viewing users toggles reaction');
  if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)){fs.mkdirSync('.qa/video',{recursive:true});await page.screenshot({path:'.qa/video/overflow.png'});console.log(width,await page.evaluate(()=>[...document.querySelectorAll('main *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(e=>({tag:e.tagName,cls:e.className,right:e.getBoundingClientRect().right}))));throw Error('page overflow')}
  await player.getByRole('button',{name:'Настройки видео',exact:true}).click();fs.mkdirSync('.qa/video',{recursive:true});await page.screenshot({path:`.qa/video/player-${width}.png`});
  await page.keyboard.press("Escape");await popup.waitFor({state:"hidden"});
 }
 const admin=page.locator('#counter');await admin.getByLabel('ID материала').fill('1');await admin.getByRole('button',{name:'Открыть счётчик'}).click();await admin.getByLabel('Причина изменения').fill('Проверочная корректировка');await admin.getByRole('button',{name:'Добавить просмотры'}).click();await page.waitForFunction(()=>document.querySelector('#counter [role=status]')?.textContent.includes('сохранён'));assert.equal(counter.displayed,112);
 conflict=true;await admin.getByLabel('Причина изменения').fill('Проверка конфликта');await admin.getByRole('button',{name:'Уменьшить просмотры'}).click();await admin.getByText('Счётчик изменён другим сотрудником').waitFor();assert.equal(counter.displayed,112);assert.equal(await admin.getByLabel('Причина изменения').inputValue(),'Проверка конфликта');
 assert.deepEqual(errors,[]);console.log('PASS video: MP4 position/pause, speed, automatic caption polling, caption state across quality, comment reactors, counter conflict, layouts 320/390/1440.');
 }finally{await browser.close();server.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
