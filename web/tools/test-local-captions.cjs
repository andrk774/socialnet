const assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const base=process.argv[2];
assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || "/usr/bin/chromium"});
 try {
  const page=await browser.newPage({serviceWorkers:"block"});
  let violations=0;
  const downloads=[];
  page.on("console",m=>{if(m.type()==="error") console.error(m.text().slice(0,220))});
  page.on("pageerror",e=>console.error(e.message.slice(0,220)));
  await page.route("**/*",route=>{
   const req=route.request(), u=new URL(req.url());
   if(u.origin!==base || req.method()!=="GET" || u.search){violations++;return route.abort()}
   if(u.pathname==="/test-captions")return route.fulfill({contentType:"text/html",body:"<meta charset=utf-8><main></main>"});
   if(u.pathname.endsWith(".onnx"))downloads.push(u.pathname);
   return route.continue();
  });
  await page.goto(base+"/test-captions");
  await page.evaluate(async()=>{
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {VideoTranscript}=await import("/static/app/videotranscript.js");
   render(h(VideoTranscript,{cues:[{from:1,text:"Hello, world!"},{from:6,text:"I love music."}],
    duration:String,seek:n=>window.mark=n}),document.querySelector("main"));
  });
  if(await page.evaluate(()=>!!globalThis.Translator))await page.getByLabel("Модель SocialNet").check({timeout:5000});
  await page.getByText(/130 МБ/).waitFor({timeout:5000});
  assert.equal(downloads.length,0);
  await page.getByRole("button",{name:"Перевести на русский"}).click();
  await page.getByText(/Показать оригинал|Не удалось перевести/).waitFor({timeout:115000});
  const lines=page.locator(".sn-line");
  const text=await lines.allTextContents();
  assert.match(text[0],/привет|здравств/i);
  assert.match(text[1],/музык/i);
  assert.equal(new Set(downloads).size,2);
  await lines.nth(1).click();
  assert.equal(await page.evaluate(()=>window.mark),6);
  await page.getByRole("button",{name:"Показать оригинал"}).click();
  assert.match(await lines.nth(1).textContent(),/I love music/);
  assert.equal(violations,0);
  console.log("PASS EN → RU, seek, restore original, no external requests",text);
 } finally {await browser.close()}
})().catch(e=>{ console.error(String(e).slice(0,370));process.exitCode=1 });
