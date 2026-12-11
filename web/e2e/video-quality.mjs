import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,id]=process.argv.slice(2),browser=await chromium.launch(),errors=[];
try{
 const page=await browser.newPage({viewport:{width:1100,height:900}});page.on('pageerror',e=>errors.push(String(e)));
 await page.addInitScript(()=>{const original=HTMLMediaElement.prototype.canPlayType;HTMLMediaElement.prototype.canPlayType=function(type){return /mpegurl/i.test(type)?'':original.call(this,type)}});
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
 assert.deepEqual(errors,[]);await mkdir('.qa/video',{recursive:true});await page.screenshot({path:'.qa/video/quality.png'});
 console.log('MP4 720p/360p, paused position, playing position and return to best quality PASS');
}finally{await browser.close()}
