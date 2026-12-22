const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const root=path.resolve(__dirname,'../static');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  for(const [width,theme] of [[360,'dark'],[1280,'light']]){
   const page=await browser.newPage({viewport:{width,height:850},colorScheme:theme});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5000);
   await page.route('**/*',route=>{
    const u=new URL(route.request().url()),p=u.pathname;
    if(u.origin!=='http://localhost')return route.abort();
    if(p==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><html data-theme="${theme}">
     <meta charset=utf-8><link rel=stylesheet href="/entry.css"><header class=topbar>SocialNet</header>
     <main id=mount></main><article class=post>Запись</article>
     <script type=module>
     import {h,render} from '/vendor/preact/index.js';
     import {ThemePicker} from '/app/animationsettings.js';
     import {byDescription} from '/app/musicrecommendations.js';
     import {watchCorrection} from '/app/watch-sync.js';
     window.pick=q=>byDescription([{id:'a',title:'Ballad',artist:'A'},{id:'b',title:'Highway',artist:'B'}],{a:'баллада'},q).map(t=>t.id);
     window.correct=watchCorrection;
     render(h(ThemePicker,{value:'${theme}',onChange(){}}),document.querySelector('#mount'));
     </script>`});
    const file=path.resolve(root,'.'+p);
    if(file.startsWith(root+'/')&&/\.(js|css)$/.test(file)&&fs.existsSync(file))return route.fulfill({path:file,contentType:p.endsWith('js')?'text/javascript':'text/css'});
    return route.abort();
   });
   await page.goto('http://localhost/');
   const c=page.locator('.classic-choice input');
   await c.check();
   assert.equal(await page.evaluate(()=>localStorage.getItem('sn-classic')),'1');
   assert.equal(await page.evaluate(()=>getComputedStyle(document.querySelector('.post')).borderRadius),'6px');
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
   await c.uncheck();
   assert.equal(await page.evaluate(()=>document.documentElement.dataset.layout),undefined);
   assert.deepEqual(await page.evaluate(()=>pick('за рулём')),['b']);
   assert.deepEqual(await page.evaluate(()=>pick('для свидания')),['a']);
   assert.deepEqual(await page.evaluate(()=>correct(10,99,true,0,8000,100)),{position:100,rate:1});
   assert.deepEqual(await page.evaluate(()=>correct(10,10.5,true,10,10)),{position:null,rate:1.05});
   assert.deepEqual(await page.evaluate(()=>correct(10,-5,false,0,0,100)),{position:0,rate:1});
   assert.deepEqual(await page.evaluate(()=>correct(10,NaN,true,0,0)),{position:null,rate:1});
   assert.deepEqual(errors,[]);console.log('PASS',width,theme);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
