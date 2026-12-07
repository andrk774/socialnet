const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),social='https://social.test',mango='https://mango.test';
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const mobile of [false,true]){
   const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:1000},isMobile:mobile,hasTouch:mobile});
   let configured=false,ready=false,loginRequired=false;
   await context.route('**/*',async route=>{
    const u=new URL(route.request().url());
    const send=(body,contentType='text/html')=>route.fulfill({body,contentType});
    if(u.origin===mango){
     if(u.pathname==='/lab/integration')return send(`<script>setInterval(()=>parent.postMessage({type:'mango-android-lab',ready:window.ready,loginRequired:window.loginRequired},'${social}'),100)</script>`);
     return send('<meta charset="utf-8"><h1>Android-лаборатория</h1><button>Обновить экран</button><label>APK<input type="file"></label>');
    }
    if(u.pathname==='/api/v1/auth/providers')return send(JSON.stringify({android_lab_url:configured?mango+'/lab':''}),'application/json');
    if(u.pathname.startsWith('/api/v1/'))return send(JSON.stringify(u.pathname.endsWith('/categories')?{}:{items:[]}),'application/json');
    if(u.pathname.startsWith('/static/')){
     const file=path.resolve(root,'.'+u.pathname.slice(7));
     if(!file.startsWith(root+path.sep))return route.abort();
     try{return send(fs.readFileSync(file),file.endsWith('.css')?'text/css':'text/javascript')}catch{return route.fulfill({status:404,body:''})}
    }
    return send('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="mount"></div>');
   });
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   async function open(slug){
    await page.goto(social+'/services'+(slug?'/'+slug:''));
    await page.evaluate(async slug=>{const {h,render}=await import('/static/vendor/preact/index.js');const {ServicesPage}=await import('/static/app/services.js');render(h(ServicesPage,{slug}),document.getElementById('mount'))},slug);
    await page.locator('.store-header').waitFor();
   }
   const card=page.locator('a.store-card-link[href="/services/android-lab"]');
   await open();await page.waitForTimeout(200);assert.equal(await page.locator('.android-lab-probe').count(),0);assert.equal(await card.count(),0);
   configured=true;await open();await page.locator('.android-lab-probe').waitFor({state:'attached'});
   async function report(state){
    ready=state.ready;loginRequired=state.loginRequired||false;
    const probe=await page.locator('.android-lab-probe').elementHandle(),frame=await probe.contentFrame();
    await frame.waitForLoadState();await frame.evaluate(s=>Object.assign(window,s),{ready,loginRequired});
    await page.waitForTimeout(200);
   }
   await report({ready:false});assert.equal(await card.count(),0);
   // Same origin text in a forged event is insufficient without the probe window.
   await page.evaluate(origin=>window.dispatchEvent(new MessageEvent('message',{origin,data:{type:'mango-android-lab',ready:true},source:window})),mango);
   assert.equal(await card.count(),0);
   await report({ready:true});await card.waitFor();
   await page.getByRole('searchbox',{name:'Поиск приложений'}).fill('Android');
   await card.waitFor();assert.equal(await card.count(),1);
   assert.equal(await card.getAttribute('href'),'/services/android-lab');
   await open('android-lab');await report({ready:true});await page.locator('.android-lab-frame').waitFor();
   await page.frameLocator('.android-lab-frame').getByRole('button',{name:'Обновить экран'}).waitFor();
   const rect=await page.locator('.android-lab-frame').boundingBox();assert.ok(rect.width>300&&rect.height>=480,JSON.stringify(rect));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,`android-lab-${mobile?'mobile':'desktop'}.png`)});
   await report({ready:false});await page.locator('.android-lab-frame').waitFor({state:'detached'});
   await report({ready:false,loginRequired:true});assert.equal(await page.getByRole('link',{name:'Войти в Mango'}).getAttribute('href'),mango+'/login?next=/lab');
   await open();await report({ready:true});await card.waitFor();await report({ready:false});await card.waitFor({state:'detached'});
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS: standalone hidden; readiness-gated service; forged message rejected; embedded desktop/mobile lab; disconnect removal and sign-in recovery');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
