import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,id]=process.argv.slice(2),browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||process.env.CHROME_PATH||undefined}),errors=[];
try{
 const page=await browser.newPage({viewport:{width:1100,height:900}});page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>{const original=HTMLMediaElement.prototype.canPlayType;HTMLMediaElement.prototype.canPlayType=function(type){return /mpegurl/i.test(type)?'':original.call(this,type)}});
 // This test mounts the unbundled Video component itself. Do not race a second auth client from boot.js.
 await page.route(base+"/",route=>route.fulfill({contentType:"text/html",body:`<!doctype html><link rel="stylesheet" href="/static/entry.css"><body></body>`}));
 await page.goto(base);await page.evaluate(async()=>{const api=await import('/static/app/api.js');await api.login('quality@example.com','password-quality')});
 await page.evaluate(async id=>{const [{h,render},{Video},api]=await Promise.all([import('/static/vendor/preact/index.js'),import('/static/app/posts.js'),import('/static/app/api.js')]);const v=await api.get('/videos/'+id),root=document.createElement('section');root.id='quality-test';document.body.prepend(root);render(h(Video,{id,src:v.hls_url,mp4:v.mp4_url,poster:v.poster_url,title:v.title}),root)},id);
 const video=page.locator('#quality-test video'),select=page.locator('#quality-test').getByLabel('Качество видео');
 await page.locator('#quality-test').getByRole('button',{name:'Настройки видео',exact:true}).click();
 await select.locator('option[value="360p"]').waitFor({state:'attached'});
 await video.evaluate(v=>{v.muted=true;v.preload='auto';v.load()});await page.waitForFunction(()=>document.querySelector('#quality-test video')?.readyState>=2);
 await video.evaluate(v=>{v.currentTime=4});await page.waitForFunction(()=>!document.querySelector('#quality-test video').seeking);
 await select.selectOption('360p');await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===360&&v.readyState>=2&&!v.seeking});
 let state=await video.evaluate(v=>({paused:v.paused,time:v.currentTime}));assert(state.paused&&Math.abs(state.time-4)<.3,JSON.stringify(state));
 await video.evaluate(v=>v.play());await page.waitForFunction(()=>document.querySelector('#quality-test video').currentTime>4.2);
 const position=await video.evaluate(v=>v.currentTime);await select.selectOption('720p');await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===720&&!v.paused&&v.readyState>=2&&!v.seeking});
 state=await video.evaluate(v=>({paused:v.paused,time:v.currentTime}));assert(!state.paused&&state.time>=position-.3&&state.time<position+2,JSON.stringify(state));
 await video.evaluate(v=>v.pause());await select.selectOption('');await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===720&&v.readyState>=2&&!v.seeking});assert(await video.evaluate(v=>v.paused));
 // A failed high-quality stream must continue in the embedded player.
 const before=await video.evaluate(async v=>{await v.play();return v.currentTime});
 await video.evaluate(v=>v.dispatchEvent(new Event("error")));
 await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===360&&v.readyState>=2&&!v.paused&&!v.seeking},null,{timeout:6000});
 state=await video.evaluate(v=>({src:v.currentSrc,time:v.currentTime}));
 assert(state.src.endsWith('/360p.mp4')&&state.time>=before-.3&&state.time<before+2,JSON.stringify(state));
 await video.evaluate(v=>v.pause());
 console.log('automatic fallback from 720p to 360p kept position and playback PASS');
 let unavailable=0;
 await page.route('**/720p.mp4',route=>{unavailable++;return route.fulfill({status:503,body:""})});
 await select.selectOption("720p");
 await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===360&&v.readyState>=2&&!v.seeking&&document.querySelector('#quality-test select[aria-label="Качество видео"]').value==="360p"},null,{timeout:8000});
 assert(unavailable>0 && unavailable<=2);
 assert(await video.evaluate(v=>v.paused));
 console.log('HTTP 503 on high quality switched back to 360p without autoplay PASS');
 // When both variants fail, show a single retry control, not an endless loop.
 await page.route('**/360p.mp4',route=>route.fulfill({status:503,body:""}));
 await select.selectOption("720p");
 const retry=page.locator('#quality-test').getByRole('button',{name:'Повторить',exact:true});
 await retry.waitFor({timeout:8000});
 assert(unavailable<=4);
 await page.unroute('**/720p.mp4');await page.unroute('**/360p.mp4');
 await page.keyboard.press("Escape");
 await page.getByRole("dialog",{name:"Настройки видео"}).waitFor({state:"hidden",timeout:3000});
 await retry.click();
 await page.waitForFunction(()=>{const v=document.querySelector('#quality-test video');return v.videoHeight===720&&v.readyState>=2&&!v.seeking},null,{timeout:8000});
 assert(await video.evaluate(v=>v.paused && v.currentTime>3.7));
 console.log('retry after both files became unavailable recovered position PASS');
 assert.deepEqual(errors,[]);await mkdir('.qa/video',{recursive:true});await page.screenshot({path:'.qa/video/quality.png'});
 console.log('MP4 720p/360p, paused position, playing position and return to best quality PASS');
}finally{await browser.close()}
