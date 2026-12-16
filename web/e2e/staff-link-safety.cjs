const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.WORKFLOW_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../static');let checks=0,verdict='no_known_threats',delay=0,deny=false;const errors=[];
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://local');
 const json=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
 if(u.pathname==='/fixture'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/style.css"><link rel="stylesheet" href="/static/staff.css"><div id="app"></div></html>');}
 if(u.pathname==='/api/v1/links/check'){checks++;await new Promise(resolve=>setTimeout(resolve,delay));return json({status:verdict});}
 if(u.pathname==='/api/v1/staff/private/reviews'&&req.method==='POST')return json({id:'review-test',subject_id:12,scope:'messages',reason:'Проверка тестового обращения',expires_at:new Date(Date.now()+30*60e3).toISOString()},201);
 if(u.pathname.endsWith('/conversations/7'))return deny?json({error:{code:'permission_denied',message:'Доступ отозван'}},403):json({items:[{id:3,sender_id:12,body:'Тестовое сообщение',created_at:new Date().toISOString(),encrypted:false,attachment_count:0}],next_cursor:null});
 if(u.pathname.endsWith('/conversations'))return json({items:[{id:7,title:'Тестовый диалог',kind:'direct',members:[12,13]}],next_cursor:null});
 if(req.method==='DELETE')return json({});
 if(u.pathname.startsWith('/api/'))return json({error:{code:'unauthorized',message:'fixture'}},401);
 let file=u.pathname.startsWith('/static/')?path.resolve(root,'.'+u.pathname.slice(7)):path.join(root,'index.html');
 if(!file.startsWith(root)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 const type=file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webp')?'image/webp':'text/html';res.writeHead(200,{'Content-Type':type});fs.createReadStream(file).pipe(res);
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{const ctx=await browser.newContext({viewport:{width:1280,height:900}});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));let external=0,lastReferrer='';await ctx.route('https://destination.example/**',async route=>{external++;lastReferrer=route.request().headers().referer||'';await route.fulfill({contentType:'text/html',body:'<h1>Destination fixture</h1>'});});
 const away=url=>origin+'/away#'+encodeURIComponent(url);
 await page.goto(away('https://destination.example/ok'));await page.waitForURL('https://destination.example/ok');assert.equal(external,1);assert.equal(checks,1);assert.equal(lastReferrer,'');
 verdict='blocked';await page.goto(away('https://destination.example/bad'));await page.getByRole('heading',{name:'Переход заблокирован'}).waitFor();assert.equal(await page.getByRole('link',{name:'Перейти на сайт'}).count(),0);assert.equal(external,1);
 verdict='unavailable';await page.goto(away('https://destination.example/unknown'));await page.getByRole('heading',{name:'Проверка временно недоступна'}).waitFor();assert.equal(external,1);
 const portrait=page.locator('.link-check-portrait img');
 await portrait.evaluate(el=>el.decode());
 assert.equal(await portrait.getAttribute('src'),'/static/link-bengal.webp');
 for(const [width,theme] of [[1280,'light'],[390,'light'],[320,'dark']]){
  await page.setViewportSize({width,height:820});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
  assert(await portrait.isVisible());
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow at '+width);
  if(process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'link-'+width+'.png'),fullPage:true});
 }
 await page.setViewportSize({width:1280,height:900});
 verdict='no_known_threats';delay=250;await page.goto(away('https://destination.example/cancel'));await page.getByRole('button',{name:'Отменить переход'}).click();await page.getByRole('heading',{name:'Переход отменён'}).waitFor();assert.equal(external,1);delay=0;
 const before=checks;await page.goto(away('http://127.0.0.1/private'));await page.getByRole('heading',{name:'Переход заблокирован'}).waitFor();assert.equal(checks,before);
 await page.goto(origin+'/fixture');await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {LinkSecuritySetting}=await import('/static/app/link-check.js');render(h(LinkSecuritySetting,{}),document.getElementById('app'));});await page.getByRole('checkbox').uncheck();
 await page.goto(away('https://destination.example/disabled'));await page.waitForURL('https://destination.example/disabled');assert.equal(checks,before);assert.equal(external,2);
 await page.goto(origin+'/fixture');await page.evaluate(async()=>{localStorage.removeItem('socialnet-link-check-enabled');history.replaceState(null,'','/admin?tab=private&user=12');const {setMe}=await import('/static/app/session.js');setMe({id:99,username:'staff',role:'user',permissions:['private.messages.read']});const {h,render}=await import('/static/vendor/preact/index.js');const {AdminPage}=await import('/static/app/admin.js');render(h(AdminPage,{}),document.getElementById('app'));});
 await page.getByRole('heading',{name:'Служебный просмотр'}).waitFor();assert.equal(await page.getByRole('tab').count(),1);await page.getByLabel('Основание просмотра').fill('Проверка тестового обращения');await page.getByRole('button',{name:'Открыть служебный просмотр'}).click();await page.getByRole('button',{name:/Тестовый диалог/}).click();await page.getByText('Тестовое сообщение',{exact:true}).waitFor();
 await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.getByRole('button',{name:'К диалогам'}).click();deny=true;await page.getByRole('button',{name:/Тестовый диалог/}).click();await page.getByRole('alert').waitFor();assert.equal(await page.getByText('Тестовое сообщение',{exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:/Тестовый диалог/}).count(),0);
 assert.deepEqual(errors,[]);console.log('PASS: automatic redirects, phishing block, unavailable, cancel, local URL block, opt-out, no referrer, staff capability tabs, review, revoked access and mobile layout');
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
