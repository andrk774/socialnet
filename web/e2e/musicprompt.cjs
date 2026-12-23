// Synthetic fixtures. No account data, model calls or network requests.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"../static");
const id="9c8cbe57-9abe-4be1-81de-9111299784be";
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:320,height:760}});
  page.setDefaultTimeout(6000);
  const requests=[],errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",async route=>{
   const {hostname,pathname:p}=new URL(route.request().url());
   if(hostname!=="music.test")return route.abort();
   if(p==="/")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><main></main>'});
   if(p==="/api/v1/ai/status")return route.fulfill({json:{text:true,images:true}});
   if(p==="/api/v1/ai/generate"){
    const data=route.request().postDataJSON();
    requests.push(data);
    return route.fulfill({json:data.kind==="image"?{id}:{text:"Джаз"}});
   }
   if(p.startsWith("/media/"))return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36"/>'});
   const file=path.resolve(root,p.slice(8));
   if(!p.startsWith("/static/")||!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file});
  });
  await page.goto("https://music.test/");
  await page.evaluate(async()=>{
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {MusicPrompt,CoverPrompt}=await import("/static/app/musicprompt.js");
   render(h("section",{},h(MusicPrompt,{tracks:[{id:"1",title:"Личный трек",artist:"Трио"}],tags:{"1":"Джаз"},open:(_,tracks)=>document.title=tracks[0].title}),h(CoverPrompt,{user:4,list:5})),document.querySelector("main"));
  });
  const click=text=>page.getByText(text,{exact:true}).click();
  await click("Подобрать по описанию");
  await page.locator("input").first().fill("Атмосфера бара");
  await page.getByText("Совпадений пока нет",{exact:false}).waitFor();
  assert.equal(requests.length,0);
  await click("Расширить запрос с ИИ");
  await click("Открыть подборку · 1");
  assert.equal(await page.title(),"Личный трек");
  await click("Обложка плейлиста");
  await page.locator("input").last().fill("Туманные горы");
  await click("Создать с ИИ");
  await click("Применить обложку");
  const current=()=>page.evaluate(()=>localStorage.getItem("sn-playlist-cover:4:5"));
  assert.equal(await current(),id);
  await click("Снять обложку");
  assert.equal(await current(),null);
  assert.deepEqual(requests.map(r=>r.kind),["chat","image"]);
  assert.ok(!JSON.stringify(requests).match(/Личный трек|Трио/));
  assert.deepEqual(errors,[]);
  console.log("Music prompt, explicit AI calls, catalog privacy, local cover OK");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
