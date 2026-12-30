// Local fixtures only. Hold uploads open to check the UI before a server response.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static'), origin='http://127.0.0.1:57071';
const css=fs.readFileSync(path.join(root,'index.html'),'utf8').split('\n').filter(x=>x.includes('rel="stylesheet"')).join('\n').replaceAll('/static/','/');
const key={name:'frame.png',mimeType:'image/png',buffer:fs.readFileSync(path.join(root,'login-people.png'))};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 for (const width of [1090,375,320]){
 const p=await browser.newPage({viewport:{width,height:850},colorScheme:width===375?'dark':'light',reducedMotion:width===320?'reduce':'no-preference'}),errors=[],posts=[],uploads=[],playlists=[];
 p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(5800);
 await p.route('**/*',async r=>{
   const req=r.request(),u=new URL(req.url()),k=u.pathname;
   if(u.origin!==origin)return r.abort();
   if(k==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ru"><meta charset="utf-8">'+css+'<body><div id="root"></div></body></html>'});
   if(k==='/api/v1/media')return new Promise(resolve=>uploads.push(async id=>{try{await r.fulfill({status:id?201:500,json:id?{id,thumb_url:'/icon.svg',url:'/icon.svg'}:{error:{code:'bad',message:'Проверьте соединение и выберите снимок ещё раз.'}}})}catch{}finally{resolve()}}));
   if(k==='/api/v1/posts'){posts.push(req.postDataJSON());return r.fulfill({status:201,json:{id:99}})}
   if(k.endsWith('/music'))return r.fulfill({json:{items:[{id:'alpha',title:'Memories',artist:'Vinyl Sounds',cover_url:'/icon.svg',duration_sec:190,url:'/fixture1'},{id:'beta',title:'Очень длинное название проверка компоновки',artist:'Исполнитель песни',duration_sec:70,url:'/fixture2'}]}});
   if(k.endsWith('/playlists'))return r.fulfill({json:{items:[{id:43,title:'Поездка'}]}});
   if(k.endsWith('/playlists/43/tracks')){playlists.push(req.postDataJSON());return r.fulfill({json:{}})}
   if(k.startsWith('/api/v1/'))return r.fulfill({json:{items:[],data:{},revision:1,next_cursor:null}});
   const file=path.resolve(root,'.'+k);
   if(file.startsWith(root+path.sep)&&fs.existsSync(file))return r.fulfill({path:file});
   return r.fulfill({status:404});
 });
 await p.goto(origin);
 await p.evaluate(async()=>{
  const {h,render}=await import('/vendor/preact/index.js');const {setMe}=await import('/app/session.js');
  const {Composer}=await import('/app/posts.js');const {ProfileMedia}=await import('/app/profilemedia.js');
  const {CommentExtras,emptyDraft}=await import('/app/commenttools.js');
  const ctl=await import('/app/playback.js');window.calls=[];
  ctl.connectPlayback({toggle:(tracks,i)=>{calls.push('play');ctl.publishPlayback({id:tracks[i].id,paused:false,elapsed:12,length:190})},seek:()=>{},next:()=>calls.push('next'),mix:async()=>{calls.push('mix');return true},playlistChanged:()=>calls.push('playlist')});
  setMe({id:1,first_name:'Тест',username:'fixture',permissions:[]});
  let draft=emptyDraft();
  const {ErrorToasts}=await import('/app/ui.js');const mount=()=>render(h('main',{},[h(ErrorToasts,{}),h(Composer,{onPosted:()=>{}}),h(ProfileMedia,{id:1}),h(CommentExtras,{value:draft,onChange:n=>{draft=n;mount()}})]),document.querySelector('#root'));
  mount();
 });
 const q=s=>p.locator(s).first(),btn=name=>p.getByRole('button',{name,exact:true}).first();
 const input=q('input[accept*="image/png"][multiple]'), submit=q('button[type=submit].primary');
 await input.setInputFiles([key,{...key,name:'second.png'}]);
 await p.waitForFunction(()=>document.querySelectorAll('.sn-photo-pending').length===2&&document.querySelector('.sn-photo-pending img').naturalWidth>0);
 assert(await submit.isDisabled());assert.equal(uploads.length,1);
 await btn('Отменить загрузку фото').click();await p.waitForTimeout(250);await uploads[0](1);
 for(let i=0;i<25&&uploads.length<2;i++)await p.waitForTimeout(70);
 await uploads[1](2);await btn('Убрать фото').waitFor();
 assert.equal(await p.locator('.composer-photos li').count(),1);
 await submit.click();await p.waitForTimeout(240);
 assert.deepEqual(posts[0].photo_ids,[2]);assert(!JSON.stringify(posts[0]).includes('blob:'));
 await input.setInputFiles(key);await q('.sn-photo-pending').waitFor();await p.waitForTimeout(180);await uploads[2](null);
 await q('.sn-photo-pending').waitFor({state:'detached'});
 const alerts=p.locator('.sn-error-popup');
 await alerts.first().waitFor();
 assert.match(await alerts.first().innerText(),/Не удалось загрузить фото/);
 await p.evaluate(async()=>{
  const {showActionError}=await import('/app/ui.js'),{ApiError}=await import('/app/api.js');
  for(let i=0;i<2;i++)showActionError(new ApiError(413,'x','Слишком длинное имя файла '+'ж'.repeat(70)),()=>{throw Error('unexpected')});
 });
 await p.waitForFunction(()=>document.querySelectorAll('.sn-error-popup').length===2);
 assert.equal(await alerts.count(),2);
 assert(await alerts.evaluateAll(rows=>rows.every(el=>el.getBoundingClientRect().x>=0&&el.getBoundingClientRect().right<=innerWidth && el.firstChild.scrollWidth<=el.firstChild.clientWidth)));
 if(width===320)assert.equal(await alerts.first().evaluate(el=>getComputedStyle(el).animationName),'none');
 await alerts.first().getByRole('button').focus();await p.keyboard.press('Escape');assert.equal(await alerts.count(),1);
 await btn('Скрыть ошибку').click();assert.equal(await alerts.count(),0);
 console.log('PASS',width,'error popups, wrapping, keyboard dismissal, duplicate prevention');
 await btn('Слушать: Memories').click();await btn('Пауза: Memories').waitFor();
 await q('.profile-track').hover();await btn('Действия: Memories').click();await btn('Добавить в плейлист').click();await btn('Поездка').click();await q('dialog[open]').waitFor({state:'detached'});
 await q('.profile-track').hover();await btn('Действия: Memories').click();await btn('Микс по треку').click();
 await q('.profile-track').hover();await btn('Действия: Memories').click();await btn('Воспроизвести следующим').click();
 assert.deepEqual(await p.evaluate(()=>calls),['play','playlist','mix','next']);assert.deepEqual(playlists,[{track_id:'alpha'}]);
 await btn('Музыка').click();await q('.sn-audio-list button').waitFor();await q('dialog input[type=search]').fill('Vinyl');assert.equal(await p.locator('.sn-audio-list button').count(),1);
 await q('.sn-audio-list button').click();await btn('Закрыть вложения').click();
 await p.evaluate(async()=>{
  const {h,render}=await import('/vendor/preact/index.js'),{PostView}=await import('/app/posts.js');
  const post={id:49,author:{id:7,username:"writer",first_name:"Алексей",last_name:"Орлов"},
   text:"Тест",photos:[{id:1,url:"/icon.svg",thumb_url:"/icon.svg"}],tracks:[],videos:[],documents:[],routes:[],poll:null,
   audience:"everyone",bookmarked:false,likes_count:0,comments_count:0,shares_count:0,
   my_reaction:null,reactions:{},created_at:"2026-12-03T22:20:00Z"};
  render(h(PostView,{initial:post}),document.querySelector("#root"));
 });
 await p.getByLabel('Открыть фотографию 1 из 1',{exact:true}).click();
 const close=btn('Закрыть просмотр');
 await close.waitFor();
 const box=await close.boundingBox(),expand=await btn('На весь экран').boundingBox();
 assert(box.width===44&&box.height===44&&box.x>=0&&box.x+box.width<=width);
 assert(expand.x>=0&&expand.x+expand.width<=box.x,'photo controls should not overlap');
 assert.notEqual(await close.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
 await close.click();
 await q('.photo-viewer').waitFor({state:'detached'});
 assert.deepEqual(errors,[]);console.log('PASS',width,'previews, cancel, failure, post IDs, profile playback, playlist, mix, next, attachment search');await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
