const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'../static');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium'});
 try{
  for(const [width,theme] of [[360,'dark'],[1280,'light']]){
   const page=await browser.newPage({viewport:{width,height:700},colorScheme:theme});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
   await page.route('**/*',route=>{
    const u=new URL(route.request().url());
    if(u.origin!=='http://localhost')return route.abort();
    if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:`<!doctype html><html data-theme="${theme}">
     <meta charset=utf-8><link rel=stylesheet href="/entry.css"><div class=shell data-motion=on><header class=topbar></header>
     <main class=card style="max-width:710px;margin:20px auto;padding:14px"></main></div>
     <script type=module>
     import {h,render} from '/vendor/preact/index.js';
     import {HeaderDecor,HeaderDesignPicker} from '/app/headerdecor.js';
     const user=Number(location.search.slice(1));
     render([h(HeaderDecor,{user}),h('div',{class:'topbar-in'},h('span',{class:'brand-mark'},'S'),h('input',{placeholder:'Поиск'}))],document.querySelector('header'));
     render(h(HeaderDesignPicker,{user}),document.querySelector('main'));
     </script>`});
    return route.fulfill({path:path.join(root,u.pathname)});
   });
   const selected=async index=>{
    await page.locator('main button').nth(index).locator('xpath=self::*[@aria-pressed="true"]').waitFor();
    assert.equal(await page.locator('header svg').count(),index?1:0);
   };
   await page.goto('http://localhost/?1'); await selected(0);
   const height=await page.locator('header').evaluate(el=>el.offsetHeight);
   for(const i of [1,2,3,4,1]){
    await page.locator('main button').nth(i).click(); await selected(i);
    assert.equal(await page.locator('header').evaluate(el=>el.offsetHeight),height);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.locator('input').click();
    assert(await page.locator('input').evaluate(el=>document.activeElement===el));
    if(process.env.SN_SHOTS && i<3)await page.screenshot({path:path.join(process.env.SN_SHOTS,'sn-decor-'+width+'-'+i+'.png'),clip:{x:0,y:0,width,height:420}});
   }
   await page.reload(); await selected(1);
   const effect = () => page.locator('header .sn-bulb').first().evaluate(e=>getComputedStyle(e).animationName);
   assert.equal(await effect(),'sn-ripple');
   assert.equal(await page.locator('header .sn-bulb').count(),8);
   assert.equal(await page.locator('header .sn-trim').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
   // Test rendered copies, not just the animation on the invisible SVG definition.
   // Exclude the moving background and caret from the sample.
   await page.addStyleTag({content:'.topbar>svg.sn-lights{background-image:none!important}'});
   const checkFrames = async moving => {
    const box=await page.locator('header').boundingBox();
    const snapshot=()=>page.screenshot({clip:{...box,height:13},caret:'hide'});
    await page.waitForTimeout(250);
    const first=await snapshot();
    await page.waitForTimeout(730);
    assert.equal(!first.equals(await snapshot()),moving,'rendered garland, '+width+'px');
   };
   await checkFrames(true);
   await page.evaluate(()=>document.documentElement.dataset.motionLevel='soft');
   assert.equal(await effect(),'sn-breathe');
   await checkFrames(true);
   await page.evaluate(()=>document.documentElement.dataset.motionLevel='off');
   assert.equal(await effect(),'none');
   await checkFrames(false);
   await page.evaluate(()=>{document.documentElement.dataset.motionLevel='full';document.querySelector('.shell').dataset.motion='off'});
   assert.equal(await effect(),'none');
   await page.evaluate(()=>document.querySelector('.shell').dataset.motion='on');
   await page.emulateMedia({reducedMotion:'reduce'});
   assert.equal(await page.locator('header .sn-gem').first().evaluate(el=>getComputedStyle(el).animationName),'none');
   await checkFrames(false);
   await page.goto('http://localhost/?2'); await selected(0);
   await page.goto('http://localhost/?1'); await selected(1);
   await page.locator('main button').first().click();await selected(0);
   await page.reload();await selected(0);
   assert.deepEqual(errors,[]);await page.close();console.log('PASS',width,theme);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
