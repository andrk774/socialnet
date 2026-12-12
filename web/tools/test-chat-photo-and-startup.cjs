const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const photos=[1,2].map(id=>({id:String(id),kind:'photo',url:`/media/original-${id}.svg`,thumb_url:`/media/thumb-${id}.svg`}));
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/v1/')){
  if (u.pathname.endsWith('/reactions')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[]}));return;}
  if (u.pathname.endsWith('/important')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message_ids:[]}));return;}
  const result=u.pathname==='/api/v1/conversations'?{items:[{id:7,kind:'direct',peer:{id:1,first_name:'Отправитель',username:'sender'}}]}:u.pathname==='/api/v1/conversations/7/messages'?{items:[{id:1,conversation_id:7,sender_id:1,attachments:photos,created_at:'2026-12-07T05:00:00Z'}]}:{items:[]};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;
 }
 if(u.pathname.startsWith('/media/')){res.setHeader('Content-Type','image/svg+xml');res.end('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1800"><rect width="900" height="1800" fill="#4183bd"/><text x="50" y="100" font-size="40">Original photo</text></svg>');return;}
 if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html');res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/mobile-layout.css"><a class="skip" href="#main">К содержимому</a><main id="main" tabindex="-1"><div id="mount"></div></main>');return;}
 const file=u.pathname.startsWith('/static/')?path.resolve(root,'.'+u.pathname.replace(/^\/static/,'')):path.join(root,'index.html');
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.html')?'text/html':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});const base='http://127.0.0.1:'+server.address().port;
 try{
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(base+'/fixture');
   await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {setMe}=await import('/static/app/session.js');setMe({id:2,first_name:'Получатель',username:'recipient'});const {ChatPage}=await import('/static/app/messages.js');render(h(ChatPage,{id:7}),document.getElementById('mount'));});
   await page.getByRole('button',{name:'Открыть фотографию'}).first().waitFor();
   if(!mobile){
    await page.keyboard.press('Tab');assert.equal(await page.locator('.skip').evaluate(e=>e===document.activeElement),true);
    assert.ok(await page.locator('.skip').evaluate(e=>e.getBoundingClientRect().top>=0));await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.activeElement?.id==='main');assert.ok(await page.locator('.skip').evaluate(e=>e.getBoundingClientRect().bottom<=0));
   }
   const opener=page.getByRole('button',{name:'Открыть фотографию'}).first();await opener.click();const dialog=page.getByRole('dialog',{name:'Просмотр фотографии'});await dialog.waitFor();
   assert.ok((await dialog.locator('.photo-view-image>img').getAttribute('src')).includes('original-1'));await page.waitForFunction(()=>document.querySelector('.photo-view-image>img')?.naturalWidth>0);
   await page.waitForFunction(()=>getComputedStyle(document.querySelector('.chat-photo-viewer')).display==='grid');
   const fit=await dialog.locator('.photo-view-image>img').boundingBox();assert.ok(fit.height> (mobile?300:500)&&fit.height<(mobile?844:1000),JSON.stringify({mobile,fit}));
   assert.equal(await dialog.getByRole('link',{name:'Отправитель'}).count(),1);
   await dialog.getByRole('button',{name:'Ответить на сообщение'}).waitFor();
   if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,`photo-viewer-${mobile?'mobile':'desktop'}.png`)});
   await dialog.getByRole('button',{name:'Увеличить',exact:true}).click();assert.equal(await dialog.getByRole('button',{name:'Вписать в экран'}).getAttribute('aria-pressed'),'true');
   await dialog.getByRole('button',{name:'Следующая фотография'}).click();assert.ok((await dialog.locator('.photo-view-image>img').getAttribute('src')).includes('original-2'));
   assert.equal(await dialog.getByRole('link',{name:'Открыть оригинал'}).getAttribute('href'),'/media/original-2.svg');
   await page.keyboard.press('ArrowLeft');assert.ok((await dialog.locator('.photo-view-image>img').getAttribute('src')).includes('original-1'));
   await page.keyboard.press('Escape');await dialog.waitFor({state:'detached'});assert.equal(await opener.evaluate(e=>e===document.activeElement),true);
   await opener.click();await page.getByRole('button',{name:'Ответить на сообщение'}).click();await page.getByRole('dialog',{name:'Просмотр фотографии'}).waitFor({state:'detached'});
   assert.equal(await page.evaluate(()=>document.body.style.overflow),'');assert.deepEqual(errors,[]);await context.close();
  }
  const page=await browser.newPage();await page.route('**/static/app/bundle.js',r=>r.abort('failed'));await page.goto(base+'/im/7');
  await page.getByText('Не удалось загрузить приложение.',{exact:false}).waitFor();assert.equal(await page.locator('.app-boot a').getAttribute('href'),base+'/im/7');
  console.log('PASS: desktop and touch photo viewer, originals, fit/zoom, navigation, Escape/focus restoration; keyboard skip navigation; failed bundle recovery preserves chat URL');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
