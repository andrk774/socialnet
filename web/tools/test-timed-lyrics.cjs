const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const root=path.resolve(__dirname,"../static");
const html=`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="/static/styles.css" rel="stylesheet"><link href="/static/music-player.css" rel="stylesheet">
<main></main><script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {MusicLyrics} from "/static/app/musiclyrics.js";
window.play=(elapsed,id="one")=>render(h(MusicLyrics,{id,key:id,title:"Example",artist:"Duo",elapsed,seek:t=>{window.lastSeek=t;window.play(t);}}),document.querySelector("main"));
window.play(0);</script>`;

(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try {
  for(const width of [320,1024]){
   const page=await browser.newPage({viewport:{width,height:720}});
   const errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   page.setDefaultTimeout(5000);
   await page.route("**/*",route=>{
    const url=new URL(route.request().url()),p=url.pathname;
    if(url.origin!=="https://fixture.test")return route.abort();
    if(p==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:html});
    if(p.startsWith("/static/")){
     const file=path.resolve(root,p.slice(8));
     if(file.startsWith(root+path.sep))return route.fulfill({path:file});
    }
    if(p==="/api/v1/tracks/one/lyrics")return route.fulfill({json:{
     text:"[00:01.50]First\n[00:04]Second",can_edit:false,
     cues:[{ms:1500,line:"First"},{ms:4000,line:"Second"}],source:"LRCLIB"
    }});
    if(p==="/api/v1/tracks/two/lyrics")return route.fulfill({json:{text:"Plain line",can_edit:true}});
    return route.fulfill({status:404});
   });
   await page.goto("https://fixture.test/");
   await page.getByText("First",{exact:true}).waitFor();
   const current=page.locator('.lyrics-timed button[aria-current="true"]');
   assert.equal(await current.count(),0);
   await page.evaluate(()=>window.play(4.3));
   assert.equal(await current.textContent(),"Second");
   await page.getByText("First",{exact:true}).click();
   assert.equal(await page.evaluate(()=>window.lastSeek),1.5);
   assert.equal(await current.textContent(),"First");
   await page.getByText("Караоке",{exact:true}).click();
   assert.equal(await page.locator(".karaoke-stage progress").getAttribute("max"),"2500");
   await page.getByText("Дальше",{exact:true}).click();
   assert.equal(await page.evaluate(()=>window.lastSeek),4);
   await page.getByText("Караоке",{exact:true}).click();
   assert.equal(await page.locator("main").evaluate(el=>el.scrollWidth<=el.clientWidth),true);
   await page.evaluate(()=>window.play(2,"two"));
   await page.getByText("Plain line",{exact:true}).waitFor();
   assert.equal(await page.locator(".lyrics-timed").count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log("Lyrics UI fixtures passed at 320 and 1024 px");
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
