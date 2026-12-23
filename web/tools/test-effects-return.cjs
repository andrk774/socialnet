const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path'),{Readable}=require('node:stream');
const social='https://social.mangoecosystem.ru',portal='https://mangoecosystem.ru';
// Run with MANGO_PORTAL_DIR set to the matching Mango Portal checkout.
// All browser requests are intercepted. This needs no network or real user sessions.
const dir=path.resolve(__dirname,'../static');
const root=path.resolve(process.env.MANGO_PORTAL_DIR || path.resolve(__dirname,'../../../mango-ecosystem/mango-portal'));
const start=social+'/settings?tab=general&test=abc#motion',coop={'Cross-Origin-Opener-Policy':'same-origin','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'"};
(async()=>{
 const {effects}=await import(root+'/src/effects.js');
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
 const ctx=await browser.newContext({viewport:{width:375,height:780}}); ctx.setDefaultTimeout(6000);
 let signed=true,fail=0,calls=[],errors=[],callbacks=0;
 ctx.on('page',p=>{p.on('pageerror',err=>{errors.push(err.message);console.log('ERROR',err.message)});p.on('console',m=>{if(m.type()==='warning')console.log('warn',m.text().slice(0,140));});});
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin===social){
   if(u.pathname==='/settings')return r.fulfill({contentType:'text/html',headers:coop,body:'<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main></main><input id="draft"></body></html>'});
   if(u.pathname.startsWith('/static/')){
    const file=path.resolve(dir,u.pathname.slice(8));
    if(u.pathname==='/static/effects-return.html'){callbacks++;assert(!u.search);}
    if(file.startsWith(dir+'/')&&fs.statSync(file,{throwIfNoEntry:false})?.isFile())return r.fulfill({path:file,headers:coop});
   }
  }
  if(u.origin===portal){
   if(u.pathname==='/effects'){
    const res={writeHead(){},end(v){this.html=v;}};
    await effects({method:'GET'},res,'/effects',signed?{sub:'fixture',csrf:'test',name:'QA'}:null,{origin:portal});
    return r.fulfill({contentType:'text/html',body:res.html,headers:{'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'"}});
   }
   if(u.pathname==='/login'){return r.fulfill({contentType:'text/html',body:'<a id="sign" href="/effects">QA sign in</a>'});}
   if(u.pathname==='/api/effects'){
    const o=req.postDataJSON();calls.push(o);assert.equal(req.headers()['x-mango-csrf'],'test');assert.equal(Object.keys(o.values).length<=21,true);assert(!('returnUrl' in o));
    if(fail){const status=fail;fail=0;return r.fulfill({status,json:{}});}
    return r.fulfill({json:o.action==='push'?{ok:true}:{values:{search:'swing'}}});
   }
   if(['/effects-id.js','/effects.css'].includes(u.pathname))return r.fulfill({path:root+'/public'+u.pathname});
   if(u.pathname==='/source')return r.fulfill({contentType:'text/html',body:'<button>open</button>'});
  }
  return r.fulfill({status:404});
 });
 const page=await ctx.newPage();
 await page.goto(start);
 await page.evaluate(async()=>{
  const {render,h}=await import('/static/vendor/preact/index.js');
  const {AnimationSettings}=await import('/static/app/animationsettings.js');
  render(h(AnimationSettings,{user:{id:1}}),document.querySelector('main'));
  document.querySelector('#draft').value='unsaved';
 });
 const menu=page.locator('.id-effects');await menu.locator('>summary').click();
 for(const test of [{action:'push'},{action:'pull',login:true,error:404},{action:'push',error:503}]){
  signed=!test.login;fail=test.error||0;
  const [popup]=await Promise.all([ctx.waitForEvent('page'),menu.locator('>button').click()]);
  await popup.waitForURL(portal+'/effects'); assert(await popup.evaluate(()=>window.opener===null));
  if(test.login){await popup.locator('a').click();signed=true;await popup.locator('#sign').click();}
  const go=popup.locator('#fx-'+test.action);
  if(test.error){await go.click();await popup.waitForFunction(()=>!document.querySelector('#fx-push').disabled);assert(!popup.isClosed());assert.equal(popup.url(),portal+'/effects');}
  const top=await page.evaluate(()=>scrollY);
  try{await Promise.all([popup.waitForEvent('close'),go.click()]);}catch(e){if(!popup.isClosed())console.log(popup.url().split('#')[0],(await popup.locator('body').innerText()).slice(0,200));throw e;}
  assert.equal(page.url(),start);assert.equal(await page.locator('#draft').inputValue(),'unsaved');assert.equal(await page.evaluate(()=>scrollY),top);
  if(test.action==='pull')assert.equal(await page.locator('#motion-search').inputValue(),'swing');
  else assert.match(await menu.innerText(),/Сохранено в Mango ID/);
  console.log('PASS isolated',test,'draft, URL, scroll, closed, original result');
 }
 assert.equal(callbacks,3);assert.equal(calls.length,5);
 const source=await ctx.newPage();await source.goto(portal+'/source?keep=1#panel');
 for(const app of ['portal','socialapp','ide']){
  const data={app,challenge:'d'.repeat(64),values:{search:'zoom'},returnUrl:'https://example.invalid/foo'};
  await source.evaluate(data=>{window.got=null;window.onmessage=e=>{window.got=e.data};document.querySelector('button').onclick=()=>window.open('/effects#'+encodeURIComponent(JSON.stringify(data)),'_blank');},data);
  const [p]=await Promise.all([ctx.waitForEvent('page'),source.locator('button').click()]);
  await p.locator('#fx-pull').click();
  if(app==='portal'){
   if(!p.isClosed())await p.waitForEvent('close');
   assert.equal(await source.evaluate(()=>window.got?.values?.search),'swing');assert.equal(source.url(),portal+'/source?keep=1#panel');
  }else{
   await p.waitForFunction(()=>document.querySelector('#fx-status').textContent.includes('получены'));assert.equal(p.url(),portal+'/effects');assert.equal(await source.evaluate(()=>window.got),null);await p.close();
  }
  console.log('PASS',app);
 }
 // A missing source tab cannot receive a result. Leave a usable manual transfer instead.
 const orphan=await ctx.newPage();
 const orphanResult={type:'mango-effects',challenge:'1'.repeat(64),values:{search:'zoom'}};
 await orphan.goto(social+'/static/effects-return.html#'+encodeURIComponent(JSON.stringify(orphanResult)));
 await orphan.locator('textarea').waitFor();
 assert.equal(orphan.url(),social+'/static/effects-return.html');
 assert.deepEqual(JSON.parse(await orphan.locator('textarea').inputValue()),orphanResult.values);
 await orphan.close();
 console.log('PASS missing original tab');
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
