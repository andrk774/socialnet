const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.WORKFLOW_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../static'),out=process.env.QA_OUTPUT||path.resolve(__dirname,'../../artifacts/trust-20261205');fs.mkdirSync(out,{recursive:true});
const labels=new Map([[1,{id:1,kind:'team',is_bot:false}],[2,{id:2,kind:'service',is_bot:true}],[3,{id:3,kind:'',is_bot:false}]]);let batches=0;
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/api/v1/account-labels'){batches++;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({items:(u.searchParams.get('ids')||'').split(',').map(Number).map(id=>labels.get(id)).filter(Boolean)}))}
 if(u.pathname.startsWith('/api/')){res.writeHead(401,{'Content-Type':'application/json'});return res.end('{}')}
 let file=u.pathname.startsWith('/static/')?path.resolve(root,'.'+u.pathname.slice(7)):path.join(root,'index.html');
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.webp')?'image/webp':'text/html');res.end(fs.readFileSync(file));
});
(async()=>{
 const {checkLink}=await import(require('node:url').pathToFileURL(path.join(root,'app/link-safety.js')).href);
 const cases=fs.readFileSync(path.resolve(__dirname,'../../testdata/link-safety.tsv'),'utf8').split(/\r?\n/).filter(s=>s&&!s.startsWith('#'));
 for(const row of cases){const [url,blocked,warning]=row.split('\t'),r=checkLink(url);assert.equal(r.blocked,blocked==='true',url);assert.equal(r.reasons.length>0,warning==='true',url)}
 for(const char of ['\n','\t','\u202e','\u2066','\u200b'])assert(checkLink('https://example.com/'+char+'path').blocked);
 assert(checkLink('https://example.com/'+'x'.repeat(8192)).blocked);
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined)});
 try{
  const ctx=await browser.newContext({viewport:{width:1280,height:900}}),page=await ctx.newPage(),external=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',route=>{if(!route.request().url().startsWith(origin)){external.push(route.request().url());return route.fulfill({status:200,body:'fixture'})}return route.continue()});
  const away=raw=>origin+'/away#'+encodeURIComponent(raw);
  await page.goto(away('https://example.com/page?secret=only-in-fragment'));
  await page.getByRole('heading',{name:'Проверка временно недоступна'}).waitFor();
  assert.equal(await page.locator('.link-check-address strong').innerText(),'example.com');assert.equal(external.length,0);
  await page.screenshot({path:path.join(out,'link-desktop.png'),fullPage:true});
  await page.getByRole('link',{name:'Перейти на сайт'}).focus();const [popup]=await Promise.all([page.waitForEvent('popup'),page.keyboard.press('Enter')]);await popup.waitForLoadState();assert.equal(external.length,1);assert.equal(await popup.evaluate(()=>window.opener),null);assert.equal(await popup.evaluate(()=>document.referrer),'');await popup.close();
  await page.goto(away('https://social.mangoecosystem.ru@evil.com/'));await page.getByRole('heading',{name:'Переход заблокирован'}).waitFor();assert.equal(await page.getByRole('link',{name:'Перейти на сайт'}).count(),0);
  await page.setViewportSize({width:390,height:844});await page.emulateMedia({colorScheme:'dark'});await page.goto(away('http://xn--e1afmkfd.xn--p1ai/'));await page.getByRole('heading',{name:'Проверка временно недоступна'}).waitFor();assert(await page.locator('.link-check-warnings').innerText());assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(out,'link-mobile-dark.png'),fullPage:true});
  await page.emulateMedia({colorScheme:'light'});await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {AccountBadge,AccountSubtitle}=await import('/static/app/account-labels.js');const {RichText}=await import('/static/app/ui.js');render(h('main',{class:'link-check'},h('h1',null,'Команда SocialNet'),...[1,2,3].map(id=>h('p',null,id===3?'Команда SocialNet (обычное имя)':id===1?'Андрей':'SocialNet',h(AccountBadge,{id}),h(AccountSubtitle,{id}))),h(RichText,{text:'Ссылка https://example.com/test'})),document.getElementById('app'))});
  await page.getByText('Сервисные уведомления').waitFor();assert.equal(await page.locator('.account-labels').count(),2);assert.equal(batches,1);assert.match(await page.getByRole('link',{name:'https://example.com/test'}).getAttribute('href'),/^\/away#/);await page.screenshot({path:path.join(out,'account-labels-mobile.png'),fullPage:true});
  labels.set(1,{id:1,kind:'',is_bot:false});await page.evaluate(()=>{window.dispatchEvent(new Event('socialnet-account-labels-changed'))});
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({ok:true,urlCases:cases.length+6,keyboard:true,noExternalPrefetch:true,noReferrer:true,mobile:true,dark:true,batching:true,screenshots:3},null,2));console.log('PASS trust checks: '+(cases.length+6)+' URL cases, browser, keyboard, privacy, badges');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
