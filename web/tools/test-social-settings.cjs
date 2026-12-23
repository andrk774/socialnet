const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root=path.resolve(__dirname,"../static");
const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/entry.css"><main></main><script type=module>
import {h,render} from "/vendor/preact/index.js";
import {setMe} from "/app/session.js";
import {InstallSocialNet} from "/app/install-socialnet.js";
import {PlusPage} from "/app/plus.js";
import {SearchPage} from "/app/search.js";
import {calendarEvent} from "/app/calendar-event.js";
setMe({id:1,username:"demo",first_name:"Тест",last_name:"",search_history_enabled:false});
window.eventFor=category=>calendarEvent({category,id:1,starts_at:"2026-01-01",ends_at:"2026-01-02",title:"Имя"},location.hostname);
if(location.pathname==="/installed")Object.defineProperty(navigator,"standalone",{value:true});
render(location.pathname==="/search"?h(SearchPage,{}):[h(InstallSocialNet),h(PlusPage)],document.querySelector("main"));
</script></html>`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844},userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1"});
  const errors=[],writes=[];
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  page.setDefaultTimeout(7000);
  const url="https://local.test";
  await page.route("**/*",r=>{
   const req=r.request(), u=new URL(req.url()), p=u.pathname;
   if(u.origin!==url)return r.abort();
   if(req.method()!=="GET"){writes.push(p);return r.abort()}
   if(["/","/installed","/search"].includes(p))return r.fulfill({contentType:"text/html",body:html});
   if(p.startsWith("/api/v1/")){
    if(p.endsWith("/plus"))return r.fulfill({json:{active:true,expires_at:new Date(Date.now()+7*86400000).toISOString(),auto_renew:false,days:30,price:25,limits:{}}});
    if(p.endsWith("/wallet"))return r.fulfill({json:{balance:45,debt:0}});
    if(p.endsWith("/search"))return r.fulfill({json:{posts:[{id:1,text:"Клип",author:{first_name:"Тест",last_name:""}},{id:2,text:"Текст",author:{first_name:"Тест",last_name:""}}],clips:[{id:1,text:"Клип",author:{first_name:"Тест",last_name:""}}]}});
    return r.fulfill({json:{items:[]}});
   }
   const file=path.resolve(root,"."+p);
   return file.startsWith(root+path.sep)&&fs.existsSync(file)?r.fulfill({path:file}):r.abort();
  });
  await page.goto(url);
  await page.locator(".settings-install summary").click();
  assert.match(await page.locator(".settings-install").innerText(),/Safari/);
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:/Сохранить дату окончания/}).click();
  const file=await download, ics=fs.readFileSync(await file.path(),"utf8");
  assert.match(ics,/UID:premium-/);assert.match(ics,/TRIGGER:-P1D/);
  assert(!ics.includes("demo"));
  assert(await page.evaluate(()=>eventFor("album").includes("UID:album-1@")&&eventFor().includes("UID:booking-1@")));
  await page.goto(url+"/installed");
  await page.locator(".plus-page").waitFor();
  assert.equal(await page.locator(".settings-install").count(),0);
  await page.goto(url+"/search?q=clip&type=all");
  await page.locator('[data-kind="clips"]').waitFor();
  assert.equal(await page.locator('.search-section a[href="/p/1"]').count(),1);
  assert.equal(await page.locator('[data-kind="posts"] a[href="/p/2"]').count(),1);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log("PASS iOS hint (emulated), installed state, calendar export without billing, unique event IDs, separate clip search without repeated posts");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
