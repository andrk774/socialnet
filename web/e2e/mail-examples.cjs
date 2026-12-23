const {chromium}=require("playwright");
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:990}});
  const errors=[],foreign=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(7000);
  await page.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin!=="https://preview.test"||!u.pathname.startsWith("/static/")||req.method()!=="GET"){
    foreign.push(req.url());return route.abort();
   }
   return route.fulfill({path:path.join(__dirname,"..",u.pathname),headers:{"Content-Security-Policy":"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'"}});
  });
  await page.goto("https://preview.test/static/mail-examples/index.html");
  await page.locator(".letter").waitFor();
  const ids=await page.locator("option").evaluateAll(options=>options.map(o=>o.value));
  assert.equal(ids.length,8);
  const fits=()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth&&document.querySelector(".letter").scrollWidth<=document.querySelector(".preview").clientWidth+1);
  for(const id of ids){
   await page.locator('nav a[href="#'+id+'"]').click();
   await page.waitForFunction(id=>document.querySelector("select").value===id,id);
   assert(await fits(),id);
   if(process.env.SHOTS&&id==="week")await page.screenshot({path:path.join(process.env.SHOTS,"mail-desktop.png"),fullPage:true});
   const subject=await page.locator(".subject").innerText();
   const title=await page.locator(".headline").innerText();
   assert.equal(await page.getByText("Отписаться",{exact:true}).count(),["account","receipt"].includes(id)?0:1);
   await page.getByText("Текст",{exact:true}).click();
   assert((await page.locator(".plain").innerText()).includes(title));
   const pending=page.waitForEvent("download");
   await page.locator(".file").click();
   const download=await pending;
   assert.equal(download.suggestedFilename(),"SocialNet-"+id+".eml");
   const data=fs.readFileSync(await download.path(),"ascii");
   const parts=data.split("Content-Transfer-Encoding: base64\r\n\r\n");
   assert.equal(parts.length,3);
   const decode=p=>Buffer.from(p.split("\r\n--")[0],"base64").toString("utf8");
   assert(decode(parts[1]).includes(title));
   const html=decode(parts[2]);
   assert(html.includes(title)&&html.includes("background-color:")&&!/href=|<script|<img/.test(html));
   assert.equal([...parts[0].matchAll(/=\?UTF-8\?B\?([^?]+)\?=/g)].map(m=>Buffer.from(m[1],"base64").toString("utf8")).join(""),"[Пример] "+subject);
   if(process.env.SHOTS)await download.saveAs(path.join(process.env.SHOTS,download.suggestedFilename()));
   await page.getByText("Письмо",{exact:true}).click();
  }
  await page.getByText("Телефон",{exact:true}).click();
  assert(await fits());
  await page.getByText("Письмо",{exact:true}).click();
  for(const width of [320,390]){
   await page.setViewportSize({width,height:810});
   for(const id of ids){
    await page.selectOption("select",id);
    await page.waitForFunction(id=>document.querySelector("nav a[aria-current]").hash==="#"+id,id);
    assert(await fits(),id+width);
    if(process.env.SHOTS&&width===390)await page.screenshot({path:path.join(process.env.SHOTS,"mail-"+id+".png"),fullPage:true});
   }
  }
  await page.locator(".action").click();
  await page.getByRole("status").waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(foreign,[]);
  console.log("8 examples OK · desktop 1280 · mobile 320/390 · isolated EML plain/html · no sending");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
