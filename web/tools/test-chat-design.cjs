const fs=require('fs'),path=require('path'),http=require('http'),assert=require('assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),out=process.env.QA_OUTPUT||fs.mkdtempSync(path.join(require('os').tmpdir(),'socialnet-ui-'));
fs.mkdirSync(out,{recursive:true});
let draft={user_id:1,enabled:true,body:'',revision:1,encrypted:false,role:'owner',group:true,channel:false};
let scheduled=[],topics=[],stickerItems=[],writes=[];
const messages=[{id:1,conversation_id:7,sender_id:1,body:'Проверяем удобство переписки и длинные сообщения.',attachments:[],created_at:'2026-12-03T10:00:00Z'},{id:2,conversation_id:7,sender_id:2,body:'Сообщение собеседника',attachments:[],created_at:'2026-12-03T10:01:00Z'}];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://local');
 if(url.pathname.startsWith('/api/v1/')){
  let data='';for await(const c of req)data+=c;let body;try{body=JSON.parse(data)}catch{}
  const p=url.pathname.slice(7);let result={items:[]};
  if(req.method!=='GET')writes.push({p,body,method:req.method});
  if(p==='/auth/login')result={access_token:'fixture'};
  else if(p==='/conversations/7/draft'){
   if(req.method==='PUT')draft={...draft,...body,revision:draft.revision+1};
   result=draft;
  }
  else if(p==='/messages/business')result={templates:['Здравствуйте!'],auto_reply:''};
  else if(p==='/conversations')result={items:[{id:7,kind:'group',title:'Беседа с очень длинным названием для проверки интерфейса',members_count:2}]};
  else if(p==='/conversations/7/reactions')result={items:[]};
  else if(p==='/conversations/7/important')result={message_ids:[]};
  else if(p==='/conversations/7/messages')result={items:messages};
  else if(p==='/conversations/7/topics'){if(req.method==='POST')topics.push({id:1,title:body.title,closed:false});result={items:topics}}
  else if(p==='/conversations/7/scheduled-messages'){if(req.method==='POST')scheduled.push({...body,id:1,status:'pending'});result={items:scheduled}}
  else if(p==='/ai/status')result={text:true,images:false};
  else if(p==='/stickers'){if(req.method==='POST')stickerItems.push({id:body.id,title:body.title,url:'/sample.svg',thumb_url:'/sample.svg'});result={items:stickerItems}}
  else if(p==='/voice')result={id:'voice1',url:'/test-voice.wav',duration_sec:3};
  else if(p==='/media')result={id:'sticker1',url:'/sample.svg',thumb_url:'/sample.svg'};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;
 }
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/mobile-layout.css"><link rel="stylesheet" href="/static/conference.css"><link rel="stylesheet" href="/static/voicemeter.css"><style>body{margin:0;padding:16px}#mount{max-width:1000px;margin:auto}.chat{height:calc(100dvh - 32px)!important}</style><div class="shell" data-motion="on" id="mount"></div></html>');return}
 if(url.pathname==='/test-voice.wav'){const wav=Buffer.alloc(44+48000);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(8000,24);wav.writeUInt32LE(16000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(48000,40);res.setHeader('Content-Type','audio/wav');res.end(wav);return}
 if(url.pathname==='/sample.svg'){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><circle cx="60" cy="60" r="50" fill="#ffcf48"/></svg>');return}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));
 if(!file.startsWith(path.resolve(root)+path.sep)){res.writeHead(403).end();return}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});const page=await browser.newPage({viewport:{width:1200,height:900}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 async function checkDialog(){assert(await page.getByRole('dialog').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}), 'dialog inside viewport');assert(await page.getByRole('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'dialog no horizontal overflow')}
 try{
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {login}=await import('/static/app/api.js');await login('fixture@example.invalid','fixture');const {setMe}=await import('/static/app/session.js');setMe({id:1,first_name:'Тест',last_name:'Дизайна',username:'qa'});const {ChatPage}=await import('/static/app/messages.js');render(h(ChatPage,{id:7}),document.getElementById('mount'))});
 await page.getByRole('button',{name:'Меню беседы'}).waitFor();
 await page.locator('.chat-log .msg').first().waitFor();
 assert.equal(await page.locator('.chat>details').count(),0);
 await page.setViewportSize({width:320,height:740});
 const field=page.getByRole('textbox',{name:'Сообщение',exact:true});
 await field.waitFor();
 const viewport=page.viewportSize();
 const largeFont=await page.addStyleTag({content:'.chat .chat-top h1,.chat .chat-form textarea{font-size:24px!important}'});
 for(const width of [320,360,390]){
  await page.setViewportSize({width,height:800});
  const title=page.locator('.chat-title-toggle');
  await title.click();assert.equal(await title.getAttribute('aria-expanded'),'true');
  assert.ok(await title.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Long title must wrap at '+width+'px');
  await title.click();assert.equal(await title.getAttribute('aria-expanded'),'false');
  const clipped=await page.evaluate(()=>[...document.querySelectorAll('.chat-top button,.chat-form button,.chat-form textarea')]
    .filter(el=>el.offsetWidth).filter(el=>{const r=el.getBoundingClientRect();return r.x<-.5||r.right>innerWidth+.5})
    .map(el=>el.getAttribute('aria-label')||el.tagName));
  assert.deepEqual(clipped,[],'Visible controls must fit at '+width+'px: '+clipped.join(','));
 }
 await largeFont.evaluate(el=>el.remove());
 await page.setViewportSize(viewport);
 assert.equal(await page.locator('.chat-compose-tools').count(),0);
 await page.getByRole('button',{name:'Меню беседы'}).click();
 const sync=page.getByRole('button',{name:/Синхронизация/});await sync.waitFor();
 assert.equal(await sync.getAttribute('aria-pressed'),'true');
 page.once('dialog',d=>d.accept());await sync.click();
 await page.locator('.chat-tool-options button[aria-pressed=false]').waitFor();
 assert.equal(draft.enabled,false);
 await page.getByRole('button',{name:/Шаблоны/}).click();
 await page.getByRole('button',{name:'Вставить в сообщение'}).click();
 assert.equal(await field.inputValue(),'Здравствуйте!');
 assert.equal(await page.getByRole('dialog').count(),0);
 await field.fill('');
 assert.equal(await page.locator('.chat-compose-tools').count(),0);
 for(const [width,theme] of [[1200,'light'],[390,'light'],[390,'dark']]){
  await page.setViewportSize({width,height:900});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await page.screenshot({animations:'disabled',path:out+'/chat-'+width+'-'+theme+'.png'});
  await page.getByRole('button',{name:'Меню беседы'}).click();await checkDialog();await page.screenshot({animations:'disabled',path:out+'/menu-'+width+'-'+theme+'.png'});
  await page.getByRole('button',{name:/Комната звонка Созвон/}).click();await checkDialog();await page.getByRole('button',{name:'Создать комнату'}).waitFor();
  await page.getByRole('button',{name:'Назад к меню беседы'}).click();await page.getByRole('button',{name:/Темы и отложенные сообщения Обсуждения/}).click();await checkDialog();
  await page.screenshot({animations:'disabled',path:out+'/topics-'+width+'-'+theme+'.png'});await page.keyboard.press('Escape');assert(await page.getByRole('button',{name:'Меню беседы'}).evaluate(e=>e===document.activeElement));
 }
 await page.getByRole('button',{name:'Меню беседы'}).click();await page.getByRole('button',{name:/Темы и отложенные/}).click();
 await page.getByRole('textbox',{name:'Новая тема'}).fill('Планы');await page.getByRole('button',{name:'Создать тему',exact:true}).click();await page.getByText('Тема создана',{exact:true}).waitFor();
 await page.getByRole('textbox',{name:'Текст',exact:true}).fill('Завтра на связи');await page.getByLabel('Когда отправить').fill('2020-01-01T10:00');await page.getByRole('button',{name:'Запланировать отправку'}).click();await page.getByText('Выберите время от 30 секунд до 365 дней вперёд.').waitFor();
 assert.equal(writes.filter(x=>x.p.endsWith('scheduled-messages')).length,0);
 await page.getByLabel('Когда отправить').fill(new Date(Date.now()+2*86400000).toISOString().slice(0,16));await page.getByRole('button',{name:'Запланировать отправку'}).click();await page.getByText('Сообщение запланировано',{exact:true}).waitFor();assert.equal(writes.filter(x=>x.p.endsWith('scheduled-messages')).length,1);await page.keyboard.press('Escape');
 await page.getByRole('button',{name:'Стикеры',exact:true}).click();await checkDialog();
 await page.getByLabel('Картинка стикера').setInputFiles({name:'bad.txt',mimeType:'text/plain',buffer:Buffer.from('bad')});await page.getByText('Выберите PNG, JPEG или GIF размером до 10 МБ.').waitFor();
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
 await page.getByLabel('Картинка стикера').setInputFiles({name:'Настроение.png',mimeType:'image/png',buffer:png});await page.getByAltText('Предпросмотр стикера').waitFor();await page.screenshot({animations:'disabled',path:out+'/stickers-mobile-dark.png'});
 await page.getByRole('button',{name:'Добавить в мои стикеры'}).click();await page.getByRole('button',{name:'Выбрать: Настроение'}).click();await page.getByRole('dialog').waitFor({state:'detached'});assert.equal(writes.filter(x=>x.p==='/conversations/7/messages').length,0);
 await page.getByRole('button',{name:'Записать видеосообщение'}).click();await checkDialog();await page.screenshot({animations:'disabled',path:out+'/video-mobile-dark.png'});await page.getByRole('button',{name:'Отмена',exact:true}).click();
 await page.getByRole('button',{name:'Действия с сообщением'}).first().click();await page.getByRole('button',{name:'Выбрать',exact:true}).click();await page.locator('.message-selection').waitFor();await page.getByRole('button',{name:'Отменить выбор'}).click();
 for(const [width,theme] of [[1200,'light'],[390,'light'],[390,'dark'],[320,'dark']]){
  await page.setViewportSize({width,height:900});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  await page.getByRole('button',{name:'Прикрепить',exact:true}).click();await checkDialog();await page.screenshot({path:out+'/attachments-'+width+'-'+theme+'.png',animations:'disabled'});
  await page.getByRole('button',{name:'Сервис Раздел SocialNet'}).click();await checkDialog();await page.screenshot({path:out+'/services-'+width+'-'+theme+'.png',animations:'disabled'});
  assert.equal(await page.locator('.chat-service-icons button svg').count(),4);
  await page.getByRole('button',{name:'Музыка',exact:true}).click();await page.getByRole('dialog').waitFor({state:'detached'});
  assert((await page.locator('.chat-form textarea').inputValue()).includes('/music'));await page.locator('.chat-form textarea').fill('');assert.equal(writes.filter(x=>x.p==='/conversations/7/messages').length,0);
 }
 await page.setViewportSize({width:390,height:900});
 await page.getByRole('button',{name:'Прикрепить',exact:true}).click();const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Фото Из галереи устройства'}).click();assert.equal((await chooser).isMultiple(),true);await page.getByRole('dialog').waitFor({state:'detached'});
 const beforeVoice=writes.filter(x=>x.p==='/voice').length;
 await page.evaluate(()=>{
   const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
   navigator.mediaDevices.getUserMedia=async options=>{
     const stream=await original(options);
     window.testMicrophone=stream.getAudioTracks()[0];
     return stream;
   };
 });
 await page.setViewportSize({width:320,height:740});
 await page.getByRole('button',{name:'Записать голосовое сообщение'}).click();
 const meter=page.locator('.sn-rec');
 await meter.waitFor({timeout:5000});
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('.sn-rec-wave i')).some(el=>parseFloat(el.style.transform.slice(7))>.16),null,{timeout:5000});
 await page.waitForFunction(()=>document.querySelector('.sn-rec [role=timer]')?.textContent==='0:01',null,{timeout:3500});
 assert(await meter.evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().right<=innerWidth));
 await meter.screenshot({path:out+'/recording.png'});
 const pulse=()=>meter.locator('.sn-rec-light').evaluate(el=>getComputedStyle(el,'::before').animationName);
 assert.equal(await pulse(),'sn-rec-pulse');
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await pulse(),'none');
 assert(await meter.getByRole('timer').isVisible());
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.getByRole('button',{name:'Отменить запись'}).click();
 await meter.waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.testMicrophone.readyState),'ended');
 assert.equal(writes.filter(x=>x.p==='/voice').length,beforeVoice);
 await page.setViewportSize({width:390,height:900});
 await page.getByRole('button',{name:'Записать голосовое сообщение'}).click();
 await page.getByRole('button',{name:'Закончить запись'}).waitFor();await page.waitForTimeout(350);await page.getByRole('button',{name:'Закончить запись'}).click();
 const voice=page.getByRole('group',{name:'Прикреплённое голосовое сообщение'});await voice.waitFor();
 await page.locator('.chat-ai-details summary').click();assert(await page.getByRole('button',{name:'Улучшить текст с ИИ'}).isDisabled());
 for(const theme of ['light','dark']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);await voice.screenshot({animations:'disabled',path:out+'/voice-'+theme+'.png'});await page.locator('.chat-ai-helper').screenshot({animations:'disabled',path:out+'/ai-'+theme+'.png'});assert(await voice.evaluate(e=>e.scrollWidth<=e.clientWidth+1))}
 await voice.getByRole('button',{name:'▶ Прослушать · 0:03'}).click();await voice.locator('audio').waitFor();await page.waitForFunction(()=>document.querySelector('.voice-preview audio')?.readyState>=2);
 await page.getByRole('button',{name:'Удалить голосовое из черновика'}).click();await voice.waitFor({state:'detached'});assert.equal(writes.filter(x=>x.p==='/conversations/7/messages').length,0);
 await page.getByRole('button',{name:'Поиск по загруженным сообщениям'}).click();await page.getByRole('searchbox').fill('собеседника');assert.equal(await page.locator('.chat-log .msg').count(),1);
 assert.deepEqual(errors,[]);console.log('PASS: chat menu, mobile/desktop/dark, Escape/focus, topic, schedule validation, sticker preview/create/select, video cancel, selection/search; voice recording/preview/remove, AI helper disabled without draft; isolated API only.');
 }catch(error){
  await page.screenshot({path:path.join(out,'failure.png'),timeout:2500}).catch(()=>{});
  throw error;
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
