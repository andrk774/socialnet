// Run after building web, using the same public MediaPipe photo as test-story-recording.cjs.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../static"),base="https://fixture.test";
const portrait=fs.readFileSync(process.env.STORY_QA_PORTRAIT);
assert.equal(require("node:crypto").createHash("sha256").update(portrait).digest("hex"),"a6f11efaa834706db23f275b6115058fa87fc7f14362681e6abe14e82749de3e");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}});
  const errors=[];
  page.setDefaultTimeout(10000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/*",r=>{
   const u=new URL(r.request().url()),p=u.pathname;
   if(u.origin!==base||r.request().method()!=="GET"){errors.push("unexpected request");return r.abort()}
   if(p==="/")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/static/entry.css"><main></main>'});
   if(p==="/portrait")return r.fulfill({contentType:"image/jpeg",body:portrait});
   if(p.startsWith("/api/"))return r.fulfill({json:{items:[]}});
   const f=path.resolve(root,p.replace(/^\/static\//,""));
   if(!f.startsWith(root+path.sep)||!fs.existsSync(f))return r.abort();
   return r.fulfill({path:f,...(p.endsWith(".mjs")?{contentType:"text/javascript"}:{})});
  });
  await page.goto(base);
  const stats=await page.evaluate(async()=>{
   const {maskCatalog}=await import("/static/app/mask-art.js");
   const {maskKinds,parseMaskPreset}=await import("/static/app/storymaskformat.js");
   const {FaceOverlay,liveKey}=await import("/static/app/face-overlay.js");
   const {photoAnchor}=await import("/static/app/mask-anchor.js");
   const {drawAtEyes}=await import("/static/app/mask-renderer.js");
   const image=new Image();image.src="/portrait";await image.decode();
   const pt=await photoAnchor(image,new AbortController().signal);
   if(!pt)throw Error("portrait not found");
   const canvas=document.createElement("canvas");canvas.width=8*140;canvas.height=8*155;
   const ctx=canvas.getContext("2d");
   const el=document.createElement("canvas");el.width=220;el.height=220;
   const c=el.getContext("2d");
   const blank=el.toDataURL(),photos=new Set(),live=new Set();
   const overlay=new FaceOverlay("",s=>{throw Error(s)});
   maskCatalog.forEach(([id,name],i)=>{
    const preset={format:"socialnet.story-mask",version:1,effects:[{kind:id,anchor:"image",x:50,y:35,size:45,rotation:0}]};
    if(parseMaskPreset(JSON.stringify(preset)).effects[0].kind!==id)throw Error(id);
    c.clearRect(0,0,220,220);c.save();c.translate(110,121);c.scale(103,103);drawAtEyes(c,id);c.restore();
    if(el.toDataURL()===blank)throw Error("empty "+id);
    photos.add(el.toDataURL());
    c.clearRect(0,0,220,220);
    overlay.set(liveKey(id),true,.5,.55,.47);
    overlay.draw(c,{readyState:2,videoWidth:220});
    if(el.toDataURL()===blank)throw Error("empty live "+id);
    live.add(el.toDataURL());
    ctx.save();ctx.translate(140*(i%8),155*Math.floor(i/8));
    ctx.beginPath();ctx.rect(0,0,140,155);ctx.clip();
    const width=76/pt.w;
    ctx.drawImage(image,70-width*pt.x,78-width*pt.y*image.height/image.width,width,width*image.height/image.width);
    ctx.save();ctx.translate(70,78);ctx.rotate(pt.angle);ctx.scale(76,76);drawAtEyes(ctx,id);ctx.restore();
    ctx.fillStyle="#202737";ctx.fillRect(0,133,140,22);ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="12px sans-serif";ctx.fillText(name,70,148);
    ctx.restore();
   });
   window.sheet=canvas.toDataURL();
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {Stories}=await import("/static/app/stories.js");
   render(h(Stories,{composerOnly:true}),document.querySelector("main"));
   return [new Set(maskKinds).size,photos.size,live.size];
  });
  assert.deepEqual(stats,[64,64,64]);
  if(process.env.QA_OUTPUT)fs.writeFileSync(path.join(process.env.QA_OUTPUT,"catalog.png"),Buffer.from((await page.evaluate(()=>window.sheet)).split(",")[1],"base64"));
  await page.getByLabel("Фото для истории").setInputFiles({name:"qa.jpg",buffer:portrait,mimeType:"image/jpeg"});
  const btn=name=>page.getByRole("button",{name,exact:true});
  const all=page.locator(".story-mask-options button");
  assert.equal(await all.count(),64);
  for(const name of ["Звери","Природа","Очки","Сказки","Шляпы","Космос","Узоры","Техно"]){
   await btn("Категория · "+name).click();
   assert.equal(await all.count(),8);
  }
  await page.getByLabel("Поиск маски").fill("олене");
  assert.equal(await all.count(),1);
  await btn("Оленёнок").click();
  await btn("На лицо · на этом устройстве").click();
  await page.getByText(/Маска установлена/).waitFor();
  const y=page.getByLabel("По вертикали",{exact:true});
  const eyes=Number(await y.inputValue());
  await btn("Категория · Шляпы").click();
  await btn("Корона").click();
  assert.ok(Number(await y.inputValue())<eyes);
  await btn("Категория · Сказки").click();
  await btn("Единорог").click();
  assert.equal(Number(await y.inputValue()),eyes);
  await btn("На лицо · на этом устройстве").click();
  await page.getByText(/Маска установлена/).waitFor();
  for(const width of [320,390,900]){
   await page.setViewportSize({width,height:840});
   await page.locator(".story-mask-preview").evaluate(el=>el.parentElement.scrollIntoView({block:"start"}));
   await page.waitForFunction(()=>document.querySelector(".story-mask-options img")?.naturalWidth>0);
   assert.ok(await page.locator("dialog").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"overflow "+width);
   if(process.env.QA_OUTPUT&&width===390)await page.screenshot({path:path.join(process.env.QA_OUTPUT,"gallery.png")});
  }
  await btn("Без маски").click();
  assert.equal(await page.getByLabel("Размер маски").count(),0);
  await page.evaluate(async()=>{
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {MaskPicker}=await import("/static/app/mask-picker.js");
   const mount=value=>render(h("div",{class:"conference"},h("aside",{class:"conf-panel"},h(MaskPicker,{mode:"conference",value,select:mount}))),document.querySelector("main"));
   mount("");
  });
  await btn("Категория · Техно").click(); await btn("Маска · Лазер").click();
  assert.equal(await btn("Маска · Лазер").getAttribute("aria-pressed"),"true");
  await btn("Категория · Эмодзи").click();
  assert.equal(await all.count(),20);
  await btn("Маска · Без маски").click();
  assert.deepEqual(errors,[]);
  console.log("PASS 64 photo presets, 64 unique photo and live renders, local portrait tracking, 8 categories, search, conference, emoji and layouts");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
