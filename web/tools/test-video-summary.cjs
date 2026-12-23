// Run after make web. No login or real service requests.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const path = require("node:path"), assert = require("node:assert/strict");
const root = path.resolve(__dirname,"../static");
(async()=>{
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try {
  const page = await browser.newPage({viewport:{width:320,height:700}});
  page.setDefaultTimeout(4500);
  const calls=[], errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*", async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!=="http://localhost")return route.abort();
   if(p==="/")return route.fulfill({contentType:"text/html",body:'<!DOCTYPE html><meta charset="UTF-8"><link href="/entry.css" rel="stylesheet"><div id="root"></div>'});
   if(p.endsWith("/summary")){
    calls.push(req.postDataJSON());
    if(p.includes("later"))await new Promise(r=>setTimeout(r,500));
    const text=p.includes("bad")?"В предоставленных субтитрах недостаточно информации.":p.includes("empty")?"  ":p.includes("later")?"Старый ответ.":"Запуск проекта 21 мая";
    return route.fulfill({json:{text,mode:"extract"}}).catch(()=>{});
   }
   if(!/^\/(app\/|vendor\/|entry\.css)/.test(p))return route.abort();
   return route.fulfill({path:path.join(root,p)});
  });
  await page.goto("http://localhost/");
  await page.evaluate(async()=>{
   const {h,render}=await import("/vendor/preact/index.js");
   const {VideoSummary}=await import("/app/videosummary.js");
   window.display=props=>render(h(VideoSummary,{...props,key:props.id,open:true,close:()=>{},seek:time=>window.played=time}),document.querySelector("#root"));
  });
  const show=props=>page.evaluate(value=>window.display(value),props);
  const create=page.getByRole("button",{name:"Создать пересказ",exact:true});
  const captions="WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n[Музыка]\n\n00:00:02.000 --> 00:00:05.000\nПишем приложение по описанию\n\n00:00:05.000 --> 00:00:07.000\nПишем приложение по описанию";
  await show({id:"waiting",status:"queued",description:"Демонстрация"});
  await page.getByText(/Идёт распознавание/).waitFor();
  assert.equal(await create.count(),0);
  await show({id:"waiting",status:"ready",captions});
  await page.locator(".sn-line").click();
  assert.equal(await page.evaluate(()=>window.played),2);
  assert.equal(calls.length,0);
  for(const id of ["bad","empty"]){
   await show({id,captions});
   await create.click();
   await page.getByText(/ИИ не выделил/).waitFor();
   assert.equal(await page.locator(".sn-line").count(),1);
   assert.equal(await page.getByText(/недостаточно информации/).count(),0);
  }
  await show({id:"nocaptions",description:"Тестовое описание"});
  await page.getByText("Тестовое описание").waitFor();
  await create.click();
  await page.getByText("Запуск проекта 21 мая").waitFor();
  assert.ok(await page.locator("dialog").evaluate(d=>d.scrollWidth<=d.clientWidth && d.getBoundingClientRect().right<=innerWidth));
  await show({id:"later",captions});
  await Promise.all([page.waitForRequest("**/later/summary"),create.click()]);
  await show({id:"next",title:"Другой ролик"});
  await page.getByText("Другой ролик").waitFor();
  await page.waitForTimeout(650);
  assert.equal(await page.getByText("Старый ответ.").count(),0);
  assert.equal(calls.length,4);
  assert.ok(calls.every(c=>c.include_media===true));
  assert.deepEqual(errors,[]);
  console.log("PASS automatic preview, seek, captions ready, consent, boilerplate and empty replies, 320px, stale response");
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
