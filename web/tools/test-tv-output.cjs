const assert=require("node:assert/strict");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../static");
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="/static/styles.css" rel="stylesheet"><link href="/static/music-player.css" rel="stylesheet">
<link href="/static/clips.css" rel="stylesheet">
<div class="deck-more-menu"></div><div class="video-toolbar"><div class="video-settings-popover"></div></div>
<div class="clips-page"><div class="clips-viewer" style="height:580px;width:100%">
<aside class="clip-actions"><div class="clip-social-actions"><div class="clip-menu">
<button>…</button><div class="clip-menu-panel"></div></div></div></aside></div></div>
<script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {TvOutput} from "/static/app/tvoutput.js";
window.calls=[];
window.mode="connect";
for(const [i,css] of [".deck-more-menu",".video-settings-popover",".clip-menu-panel"].entries()){
 const target=document.querySelector(css);
 const media=document.createElement(i===0?"audio":"video");
 const remote=new EventTarget();
 remote.state="disconnected";
 remote.prompt=async()=>{
  calls.push([i,navigator.userActivation.isActive]);
  if(mode==="cancel")throw new DOMException("cancel","NotAllowedError");
  if(mode==="missing")throw new DOMException("missing","NotFoundError");
  remote.state=remote.state==="connected"?"disconnected":"connected";
  remote.dispatchEvent(new Event(remote.state==="connected"?"connect":"disconnect"));
 };
 Object.defineProperty(media,"remote",{get:()=>mode==="unsupported"?null:remote});
 Object.defineProperty(media,"webkitShowPlaybackTargetPicker",{get:()=>mode==="airplay"?()=>calls.push(["airplay",navigator.userActivation.isActive]):undefined});
 render(h(TvOutput,{element:()=>media}),target);
}
</script>`;

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  for(const width of [320,1280]){
   const page=await browser.newPage({viewport:{width,height:680}});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   page.setDefaultTimeout(4000);
   await page.route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!=="https://fixture.test")return route.abort();
    if(url.pathname==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:html});
    const file=path.resolve(root,url.pathname.slice(8));
    if(url.pathname.startsWith("/static/")&&file.startsWith(root+path.sep))return route.fulfill({path:file});
    return route.abort();
   });
   await page.goto("https://fixture.test/");
   await page.locator(".tv-output").first().waitFor();
   assert.deepEqual(await page.evaluate(()=>calls),[]);
   for(const [i,css] of [".deck-more-menu",".video-toolbar",".clips-page"].entries()){
    await page.evaluate(active=>{
     for(const el of document.querySelectorAll("body>div"))el.style.display=el.matches(active)?"block":"none";
    },css);
    const area=page.locator(css);
    const button=area.locator(".tv-output");
    await page.evaluate(()=>window.mode="connect");
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"),"true");
    assert.deepEqual(await page.evaluate(()=>calls.at(-1)),[i,true]);
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"),"false");
    await page.evaluate(()=>window.mode="cancel");
    await button.click();
    assert.equal(await area.locator("[role=status]").count(),0);
    await page.evaluate(()=>window.mode="missing");
    await button.click();
    assert.match(await area.locator("[role=status]").textContent(),/Wi-Fi/);
    await page.evaluate(()=>window.mode="unsupported");
    await button.click();
    assert.match(await area.locator("[role=status]").textContent(),/Miracast/);
    await page.evaluate(()=>window.mode="airplay");
    await button.click();
    assert.deepEqual(await page.evaluate(()=>calls.at(-1)),["airplay",true]);
    assert.ok(await area.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log("PASS simulated Remote Playback · 320 and 1280 · music, videos and clips");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
