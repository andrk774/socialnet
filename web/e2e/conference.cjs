const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const fixture=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out=process.env.CONFERENCE_ARTIFACTS||path.resolve(__dirname,'../../artifacts/conference');fs.mkdirSync(out,{recursive:true});
(async()=>{
 const executablePath=process.env.PLAYWRIGHT_EXECUTABLE_PATH||process.env.CHROME_PATH||undefined;
 // A local test instance may only have a loopback interface for WebRTC.
 const rtcArgs=new URL(fixture.base).hostname==='127.0.0.1'?['--allow-loopback-in-peer-connection']:[];
 const browser=await chromium.launch({executablePath,channel:executablePath?undefined:'chrome',args:[...rtcArgs,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
 const problems=[],pages=[];
 const until=async(fn,message,timeout=90000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await new Promise(r=>setTimeout(r,300))}throw new Error(message)};
 async function user(name,width=1280){
  const ctx=await browser.newContext({viewport:{width,height:900},permissions:['camera','microphone'],locale:'ru-RU',acceptDownloads:true,serviceWorkers:'block'});
  const login=await ctx.request.post(fixture.base+'/api/v1/auth/login',{data:{email:name+'@example.com',password:'password-'+name}});assert.equal(login.status(),200,await login.text());
  const p=await ctx.newPage();await p.route('**/static/**',route=>{const rel=new URL(route.request().url()).pathname.slice('/static/'.length);if(rel.startsWith('call-effects/'))return route.continue();const base=path.resolve(__dirname,'../static'),file=path.resolve(base,rel);if(!file.startsWith(base+path.sep)||!fs.existsSync(file))return route.continue();const ext=path.extname(file);return route.fulfill({path:file,contentType:({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json','.woff2':'font/woff2'})[ext]||'application/octet-stream'})});p.setDefaultTimeout(90000);p.on('requestfailed',r=>{if(r.resourceType()==='script')problems.push(r.url()+': '+r.failure()?.errorText)});p.on('pageerror',e=>problems.push(e.stack||e.message));p.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource')&&m.text()!=='INFO: Created TensorFlow Lite XNNPACK delegate for CPU.')problems.push(m.text())});
  await p.addInitScript(()=>{window.testPeers=[];window.cameraRequests=0;const RTC=window.RTCPeerConnection;window.RTCPeerConnection=class extends RTC{constructor(...args){super(...args);window.testPeers.push(this)}};const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=(...args)=>{window.cameraRequests++;return gum(...args)}});
  pages.push(p);await p.goto(fixture.base+'/calls');await p.getByRole('heading',{name:'Звонки',exact:true}).waitFor();return p;
 }
 try{
  const a=await user(fixture.users[0]),b=await user(fixture.users[1]);
  const lobby=await a.evaluate(async conv=>(await import('/static/app/api.js')).post('/call-rooms',{conversation_id:conv,title:'Планирование',lobby:true}),fixture.conversation);
  const button=(p,name)=>p.getByRole('button',{name,exact:true});
  await a.goto(fixture.base+'/calls/room/'+lobby.id);
  await button(a,'Присоединиться').click();
  await b.goto(fixture.base+'/calls/room/'+lobby.id);
  await button(b,'Запросить вход').click();
  await button(a,'Ожидают · 1').click();
  assert.equal(await b.evaluate(()=>window.cameraRequests),0);
  await button(a,'Впустить').click();
  await button(b,'Присоединиться').click();
  await button(a,'Доска').click();
  await a.getByLabel('Тип карточки').selectOption('decision');
  await a.getByLabel('Текст карточки').fill('Запуск в пятницу');
  await button(a,'Добавить карточку').click();
  await button(b,'Доска').click();
  await b.getByText('Запуск в пятницу',{exact:true}).waitFor();
  await button(b,'Итоги встречи').click();
  await b.locator('.meeting-notes').filter({hasText:'Запуск в пятницу'}).waitFor();
  await button(a,'Настройки звонка').click();a.once('dialog',d=>d.accept());
  await button(a,'Завершить для всех').click();
  for(const p of [a,b])await p.getByText('До следующей встречи',{exact:true}).waitFor();
  console.log('PASS admission before media, shared decision and automatic notes');
  const made=await a.evaluate(async conv=>(await import('/static/app/api.js')).post('/call-rooms',{conversation_id:conv,title:'Командная встреча'}),fixture.conversation);
  for(const p of [a,b]){await p.goto(fixture.base+'/calls/room/'+made.id);await p.getByRole('button',{name:'Присоединиться',exact:true}).waitFor();assert.equal(await p.evaluate(()=>window.cameraRequests),0);await p.getByLabel('Камера при входе',{exact:true}).check();await p.getByLabel('Разрешаю запись общего зала и её сохранение для участников беседы').check();await p.getByLabel('Разрешаю эфир общего зала для участников беседы').check();await p.getByRole('button',{name:'Присоединиться',exact:true}).click();await p.getByRole('button',{name:'Открыть чат',exact:true}).waitFor()}
  await until(async()=>await a.evaluate(()=>window.testPeers.some(p=>p.connectionState==='connected'))&&await b.evaluate(()=>window.testPeers.some(p=>p.connectionState==='connected')),'two-way WebRTC failed');console.log('WebRTC connected');
  await until(()=>a.evaluate(()=>[...document.querySelectorAll('.conf-stage video')].filter(v=>v.videoWidth>0).length===2),'remote video missing');
  await a.screenshot({path:path.join(out,'room-desktop.png')});
  await a.getByRole('button',{name:'Реакции и поднятая рука'}).click();
  await a.getByRole('button',{name:'Реакция 🥭'}).click();
  await b.locator('.conf-floating-reactions').getByText('🥭',{exact:false}).first().waitFor();
  await a.getByRole('button',{name:'Настройки звонка'}).click();
  await a.getByRole('button',{name:'Маски и эмодзи',exact:true}).click();
  const mask=a.getByLabel('Маска · Нимб',{exact:true});
  await mask.scrollIntoViewIfNeeded();
  assert(await mask.evaluate(el=>el.clientHeight>=el.querySelector('img').offsetHeight),'Mask thumbnail must fit inside its button');
  await mask.click();
  await a.locator('.story-mask-options button[aria-label="Маска · Нимб"][aria-pressed="true"]').waitFor();
  await a.getByLabel('Положение вручную').check();
  const halo=()=>b.evaluate(()=>[...document.querySelectorAll('.conf-stage video')].some(v=>{
   if(!v.videoWidth)return false;
   const c=document.createElement('canvas');c.width=320;c.height=180;
   const ctx=c.getContext('2d');ctx.drawImage(v,0,0,320,180);
   const px=ctx.getImageData(0,0,320,180).data;
   // The vector halo has an outer stroke at y=-0.8 of the configured face width.
   // Check both arcs on the remote video and tolerate chroma loss in the codec.
   const w=320*.28, cy=180*.46-w*.8;
   let upper=0,lower=0;
   for(let i=0;i<80;i++){
    const t=i*Math.PI/40, x=Math.round(159.5+w*.45*Math.cos(t)), y=Math.round(cy+w*.10*Math.sin(t));
    let gold=false;
    for(let dy=-2;dy<=2;dy++){
     const j=((y+dy)*320+x)*4;
     if(px[j]>150&&px[j+1]>110&&px[j+2]<165&&px[j]-px[j+2]>55&&px[j]>px[j+1])gold=true;
    }
    if(gold){if(i<40)lower++;else upper++;}
   }
   return upper>23&&lower>23;
  }));
  await until(halo,'second participant did not receive the mask');
  await a.getByLabel('Маска · Без маски').click();
  await until(async()=>!(await halo()),'remote mask was not removed');
  console.log('PASS remote mask, removal and mango reaction');
  await a.getByRole('button',{name:'Открыть чат',exact:true}).click();await a.getByLabel('Сообщение в звонке').fill('Тестовое сообщение в комнате');await a.getByRole('button',{name:'Отправить',exact:true}).click();await b.getByRole('button',{name:'Открыть чат',exact:true}).click();await b.getByText('Тестовое сообщение в комнате',{exact:true}).waitFor();
  await a.getByRole('button',{name:'Настройки звонка',exact:true}).click();await a.getByRole('button',{name:'Записать звонок',exact:true}).click();await b.getByText('● Идёт запись',{exact:true}).waitFor();
  const download=a.waitForEvent('download',{timeout:90000});await b.getByRole('button',{name:'Настройки звонка',exact:true}).click();await b.getByLabel('Разрешить запись',{exact:true}).uncheck();await a.getByText('● Идёт запись',{exact:true}).waitFor({state:'hidden'});const record=await download;await record.saveAs(path.join(out,'test-call.webm'));assert(fs.statSync(path.join(out,'test-call.webm')).size>1000);
  await a.getByRole('button',{name:'Записи · 1',exact:true}).click();await a.getByRole('button',{name:'Сохранить для участников беседы',exact:true}).click();await a.getByRole('button',{name:'Скачать запись',exact:true}).waitFor();
  await b.getByRole('button',{name:'Записи',exact:true}).click();const archived=b.waitForEvent('download');await b.getByRole('button',{name:'Скачать запись',exact:true}).click();await (await archived).saveAs(path.join(out,'shared-call.webm'));assert.equal(fs.statSync(path.join(out,'shared-call.webm')).size,fs.statSync(path.join(out,'test-call.webm')).size);
  await a.getByRole('button',{name:'Настройки звонка',exact:true}).click();await b.getByRole('button',{name:'Настройки звонка',exact:true}).click();console.log('Shared recording downloaded');
  await a.getByRole('button',{name:'Виртуальный фон и аватар',exact:true}).click();await a.getByRole('button',{name:'Размытие',exact:true}).click();
  await a.getByText('Виртуальный фон включён: обработка на устройстве',{exact:true}).waitFor();
  await a.getByRole('button',{name:'Аватар',exact:true}).click();await a.screenshot({path:path.join(out,'effects-desktop.png')});console.log('Effects passed');
  await a.getByRole('button',{name:'Настройки звонка',exact:true}).click();await a.getByRole('button',{name:'Сессионные залы',exact:true}).click();await a.getByLabel('Название зала').fill('Рабочая группа');await a.getByRole('button',{name:'Создать зал',exact:true}).click();await a.getByText('Рабочая группа',{exact:true}).waitFor();
  await b.getByRole('button',{name:'Сессионные залы',exact:true}).click();await b.locator('.conf-zone').filter({hasText:'Рабочая группа'}).getByRole('button',{name:'Перейти',exact:true}).click();
  await until(()=>a.evaluate(()=>window.testPeers.every(p=>p.connectionState==='closed')),'breakout did not close old media');
  await b.getByRole('button',{name:'Открыть чат',exact:true}).click();await b.getByLabel('Сообщение в звонке').fill('Только в рабочем зале');await b.getByRole('button',{name:'Отправить',exact:true}).click();await b.getByText('Только в рабочем зале',{exact:true}).waitFor();await a.getByRole('button',{name:'Открыть чат',exact:true}).click();assert.equal(await a.getByText('Только в рабочем зале',{exact:true}).count(),0);
  await b.getByRole('button',{name:'Настройки звонка',exact:true}).click();await b.getByRole('button',{name:'Сессионные залы',exact:true}).click();await b.locator('.conf-zone').filter({hasText:'Общий зал'}).getByRole('button',{name:'Перейти',exact:true}).click();await until(()=>a.evaluate(()=>window.testPeers.some(p=>p.connectionState==='connected')),'return from breakout failed');console.log('Breakouts passed');
  await a.getByRole('button',{name:'Настройки звонка',exact:true}).click();await a.getByRole('button',{name:'Запустить эфир',exact:true}).click();await a.getByRole('button',{name:'Начать эфир',exact:true}).click();await a.getByText('● Эфир для беседы',{exact:true}).waitFor();
  assert((await a.evaluate(async conv=>(await import('/static/app/api.js')).get(`/conversations/${conv}/messages`),fixture.conversation)).items.some(m=>m.body?.includes('/calls/room/'+made.id)));
  const viewer=await user(fixture.users[2],390);await viewer.goto(fixture.base+'/calls/room/'+made.id);await viewer.getByRole('button',{name:'Смотреть эфир без камеры и микрофона',exact:true}).click();await until(()=>viewer.evaluate(()=>window.testPeers.some(p=>p.connectionState==='connected')),'broadcast viewer did not connect');assert.equal(await viewer.evaluate(()=>window.cameraRequests),0);await until(()=>viewer.evaluate(()=>document.querySelector('.conf-stage video')?.videoWidth>0),'broadcast video missing');await viewer.screenshot({path:path.join(out,'broadcast-mobile.png')});assert(await b.evaluate(()=>window.testPeers.some(p=>p.connectionState==='connected')));console.log('Broadcast passed');
  await a.setViewportSize({width:390,height:844});await a.getByRole('button',{name:'Участники',exact:true}).click();assert.equal(await a.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await a.screenshot({path:path.join(out,'participants-mobile.png')});
  await a.getByRole('button',{name:'Настройки звонка',exact:true}).click();a.once('dialog',d=>d.accept());await a.getByRole('button',{name:'Завершить для всех',exact:true}).click();await b.getByRole('heading',{name:'До следующей встречи'}).waitFor();await viewer.getByRole('heading',{name:'До следующей встречи'}).waitFor();
  assert.deepEqual(problems,[]);console.log('PASS: actual two-browser WebRTC/video, chat, consent/revocation and WebM recording, background runtime, avatar, breakout media/chat isolation, private broadcast viewer without microphone, mobile layout, host end.');
 }catch(e){for(let i=0;i<pages.length;i++){const details=await pages[i].evaluate(async()=>({videos:[...document.querySelectorAll('.conf-stage video')].map(v=>({width:v.videoWidth,ready:v.readyState,paused:v.paused,tracks:v.srcObject?.getTracks().map(t=>({kind:t.kind,state:t.readyState,muted:t.muted,enabled:t.enabled}))})),peers:await Promise.all(window.testPeers.map(async p=>({state:p.connectionState,stats:[...(await p.getStats()).values()].filter(s=>s.type==='outbound-rtp'||s.type==='inbound-rtp')})))})).catch(()=>null);fs.writeFileSync(path.join(out,`failure-${i}.json`),JSON.stringify(details,null,2))}for(let i=0;i<pages.length;i++)await pages[i].screenshot({path:path.join(out,`failure-${i}.png`)}).catch(()=>{});console.error('Browser errors:',problems);throw e}finally{for(const p of pages)p.removeAllListeners('dialog');await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
