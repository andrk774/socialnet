// Isolated browser test. All photos, tracks and videos are generated locally.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http"),os=require("node:os");
const {execFileSync}=require("node:child_process"),{chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"../static");
const fixture=process.env.SN_CREATOR_FIXTURE;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"sn-creator-"));
const make=(name,args)=>{
  const file=path.join(tmp,name);
  execFileSync(process.env.FFMPEG_EXE||"ffmpeg",["-loglevel","error",...args,file]);
  const data=fs.readFileSync(file);fs.unlinkSync(file);return data;
};
const video=make("sample.mp4",["-f","lavfi","-i","testsrc2=size=180x320:rate=24","-f","lavfi","-i","sine=frequency=660","-t","4","-c:v","libx264","-g","24","-threads","1","-c:a","aac","-movflags","+faststart"]);
const sound=make("song.wav",["-f","lavfi","-i","sine=frequency=220","-t","12","-ar","16000"]);
fs.rmdirSync(tmp);
const library=[1,2].map(n=>({id:"11111111-1111-4111-8111-11111111111"+n,title:"Видео "+n,duration_sec:4,mp4_url:"/sample"+n+".mp4",status:"ready"}));
const track={id:"123",title:"Сигнал",artist:"Тест",duration_sec:12,url:"/song.wav"};
const requests=[],errors=[],writes=[];
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost"),p=url.pathname;
 requests.push(p);
 const send=(type,body)=>{res.setHeader("content-type",type);res.end(body)};
 if(p==="/")return send("text/html",`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <link rel="stylesheet" href="/static/entry.css"><style>body{margin:0;padding:8px}#test{width:min(620px,100%);margin:auto}.case{max-width:100%;min-width:0}.test-crop{overflow:hidden;height:44px;display:flex;justify-content:flex-end}</style>
 <div id="app"></div><div class="shell" data-motion="on"><main id="test" class="content"><div id="clip" class="case"></div><div id="story" class="case"></div><div id="lists"></div><mango-motion-options open></mango-motion-options><div id="menus" class="test-crop"></div></main></div></html>`);
 if(p==="/fixture.js"&&fixture)return send("text/javascript",fs.readFileSync(fixture));
 if(p==="/static/entry.css"&&fixture)return send("text/css",fs.readFileSync(path.resolve(path.dirname(fixture),"entry.css")));
 if(p==="/song.wav")return send("audio/wav",sound);
 if(/^\/sample[12]\.mp4$/.test(p)){
   const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||"");
   res.setHeader("accept-ranges","bytes");
   if(!range)return send("video/mp4",video);
   const start=Number(range[1]),end=Math.min(video.length-1,range[2]?Number(range[2]):video.length-1);
   res.writeHead(206,{"Content-Type":"video/mp4","Content-Range":`bytes ${start}-${end}/${video.length}`,"Content-Length":end-start+1});
   return res.end(video.subarray(start,end+1));
 }
 if(p.startsWith("/api/v1/")){
   let result={items:[]};
   if(p.endsWith("/auth/login"))result={access_token:"fixture-only"};
   else if(p.endsWith("/users/1/videos"))result={items:library};
   else if(p.endsWith("/music/catalog"))result={items:[track]};
   else if(req.method!=="GET"){
     let body="";for await(const chunk of req)body+=chunk;
     writes.push({p,body});result={id:"ok"};
   }
   return send("application/json",JSON.stringify(result));
 }
 const file=path.resolve(root,p.replace(/^\/static\//,""));
 if(p.startsWith("/static/")&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())
   return send(file.endsWith(".css")?"text/css":"text/javascript",fs.readFileSync(file));
 res.writeHead(404).end();
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 const page=await browser.newPage({viewport:{width:375,height:850},serviceWorkers:"block"});
 page.setDefaultTimeout(12000);
 page.on("pageerror",e=>errors.push(e.message));
 const button=name=>page.getByRole("button",{name,exact:true});
 try {
  await page.goto("http://127.0.0.1:"+server.address().port+"/?create=clip");
  await page.evaluate(async fixture=>{
   if(fixture)await import("/fixture.js");
   else{
    await import("/static/app/motion-preferences.js");
    window.creator={
      ...await import("/static/vendor/preact/index.js"),...await import("/static/app/api.js"),
      ...await import("/static/app/clipeditor.js"),...await import("/static/app/storymasks.js"),
      ...await import("/static/app/creator-surfaces.js")
    };
   }
   const {h,render,login,ClipEditor,MotionList,ActionMenu}=window.creator;
   await login("fixture@example.invalid","fixture");
   render(h(ClipEditor,{userId:1}),document.getElementById("clip"));
   render(h(ActionMenu,{class:"track-menu"},h("summary",{},"Меню теста"),h("div",{class:"track-menu-panel"},h("button",{},"Строка"))),document.getElementById("menus"));
   window.populate=list=>render(h(MotionList,{as:"ul"},list.map(id=>h("li",{key:id},"Элемент "+id))),document.getElementById("lists"));
   window.populate([1,2]);
  },!!fixture);
  await page.getByLabel("Основное видео").selectOption(library[0].id);
  await page.getByLabel(/^Музыка/).selectOption(track.id);
  assert.equal(requests.filter(p=>/\/(wave|art|mp4)-.+\.js$/.test(p)).length,0);
  await button("Выбрать фрагмент на волне трека").click();
  const region=page.locator('.clip-wave-track [part~="region"]').first();
  await region.waitFor();
  await page.getByText(/Перетащите выделение/).waitFor();
  const bounds=await region.boundingBox();
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+24);
  await page.mouse.down();await page.mouse.move(bounds.x+bounds.width/2+54,bounds.y+24,{steps:10});await page.mouse.up();
  const from=page.getByLabel("Трек с позиции, с");
  assert(+await from.inputValue()>0,"waveform drag changes music offset");
  await from.fill("1.5");
  await page.getByLabel("Конец, с").fill("2");
  await page.waitForFunction(w=>document.querySelector(".clip-wave-track > div").shadowRoot.querySelector('[part~="region"]').getBoundingClientRect().width<w*.75,bounds.width);
  await button("Создать клип").click();
  await page.getByText(/Клип отправлен/).waitFor();
  assert.equal(JSON.parse(writes.at(-1).body).music_start,1.5);
  await page.getByLabel("Монтаж").selectOption("original");
  await page.getByLabel("Клип со звуком").selectOption(library[1].id);
  await button("Собрать MP4").click();
  const link=page.locator('a[download="remix.mp4"]');
  await link.waitFor();
  const download=page.waitForEvent("download");await link.click();
  const file=await (await download).path();
  const info=JSON.parse(execFileSync(process.env.FFPROBE_EXE||"ffprobe",["-v","error","-show_entries","stream=codec_name,duration","-of","json",file],{encoding:"utf8"}));
  assert.deepEqual(info.streams.map(x=>x.codec_name).sort(),["aac","h264"]);
  assert(info.streams.every(x=>Math.abs(Number(x.duration)-2)<.12),JSON.stringify(info));
  assert.equal(writes.length,1,"MP4 export must not publish or upload");
  await page.evaluate(async()=>{
    const {h,render,StoryMaskEditor}=window.creator;
    const sample=document.createElement("canvas");sample.width=480;sample.height=320;
    const ctx=sample.getContext("2d");ctx.fillStyle="#154f5a";ctx.fillRect(0,0,480,320);
    const raw=await new Promise(r=>sample.toBlob(r));
    render(h(StoryMaskEditor,{file:new File([raw],"base.png",{type:"image/png"}),onReady:f=>window.ready=f}),document.getElementById("story"));
  });
  await page.waitForFunction(()=>window.ready?.name==="base.png");
  await page.locator(".story-layers summary").click();
  const caption=`<b data-qa="literal">Лето</b> & ' " — 5 < 8 > 4 % _ $1 😀`;
  await page.getByLabel("Новая надпись").fill(caption);
  await button("Добавить текст").click();
  assert.equal(await button(caption).textContent(),caption);
  assert.equal(await button(caption).locator("*").count(),0,"layer title must be plain text");
  await page.waitForFunction(()=>window.ready?.type==="image/jpeg");
  await button("Стикер ⭐").click();
  await button("⭐").waitFor();
  await page.getByLabel("Поворот слоя").fill("25");
  const canvas=page.getByLabel("Предпросмотр фотографии с маской");
  await canvas.click({position:{x:30,y:30}});
  assert(+await page.getByLabel("Слой по горизонтали").inputValue()<35);
  await page.waitForFunction(()=>window.ready?.type==="image/jpeg");
  assert(await page.evaluate(async()=>{
    const bmp=await createImageBitmap(window.ready);
    const output=document.createElement("canvas");output.width=bmp.width;output.height=bmp.height;
    const ctx=output.getContext("2d");ctx.drawImage(bmp,0,0);bmp.close();
    return output.width===480&&output.height===320&&ctx.getImageData(0,0,480,320).data.some((v,i)=>i%4===0&&v>210);
  }),"text and sticker exported in JPEG");
  await button("Удалить слой").click();await button(caption).click();await button("Удалить слой").click();
  await page.waitForFunction(()=>window.ready?.name==="base.png");
  // Generate actual images and count sticker object URLs to check the pre-decode boundary.
  const images=await page.evaluate(async()=>{
    const sample=document.createElement("canvas");
    function image(width,height,type="image/png"){
      sample.width=width;sample.height=height;
      return sample.toDataURL(type).split(",")[1];
    }
    window.stickerURLs=0;
    const create=URL.createObjectURL.bind(URL);
    URL.createObjectURL=file=>{
      if(file instanceof File&&file.name.startsWith("sticker."))window.stickerURLs++;
      return create(file);
    };
    return {png:image(2048,2),jpeg:image(32,32,"image/jpeg"),wide:image(2049,2),tall:image(2,2049,"image/jpeg")};
  });
  const upload=(image,type="png")=>page.getByLabel("Свой стикер",{exact:true}).setInputFiles({
    name:"sticker."+type,mimeType:"image/"+type,buffer:Buffer.from(image,"base64")
  });
  const alert=page.locator(".story-layers [role=alert]");
  for(const [data,type,message] of [
    [images.wide,"png","2048"],[images.tall,"jpeg","2048"],
    [images.png,"jpeg","формат"],[images.jpeg,"png","формат"],
    [images.jpeg.slice(0,12),"jpeg","формат"],[images.png.slice(0,12),"png","формат"],
    ["","png","2 МБ"],[Buffer.alloc(2*1024*1024+1),"png","2 МБ"]
  ]){
    await upload(data,type);
    await page.locator(".story-layers fieldset:not([disabled])").waitFor();
    assert((await alert.textContent()).includes(message));
    assert.equal(await page.evaluate(()=>window.stickerURLs),0,"invalid sticker reached object URL");
    assert.equal(await page.locator(".story-layers [aria-pressed]").count(),0);
  }
  for(const [image,type] of [[images.png,"png"],[images.jpeg,"jpeg"]]){
    await upload(image,type);
    await page.locator(".story-layers [aria-pressed=true]").waitFor();
    await page.waitForFunction(()=>window.ready?.type==="image/jpeg");
    assert.equal(await alert.count(),0);
    await button("Удалить слой").click();
    await page.waitForFunction(()=>window.ready?.name==="base.png");
  }
  assert.equal(await page.evaluate(()=>window.stickerURLs),2);
  assert.equal(writes.length,1,"local sticker editing must not upload files");
  const listAction=async values=>page.evaluate(async list=>{
    document.getElementById("lists").scrollIntoView({block:"center",behavior:"instant"});
    const counts=[];const original=Element.prototype.animate;
    Element.prototype.animate=function(...args){if(this.closest("#lists"))counts.push(this.tagName);return original.apply(this,args)};
    window.populate(list);await new Promise(r=>setTimeout(r,90));Element.prototype.animate=original;return counts.length;
  },values);
  assert(await listAction([1,2,3])>0,"active list transition");
  await page.locator('[data-effect="lists"]').uncheck();
  assert.equal(await listAction([1,2,3,4]),0,"account preference");
  await page.locator('[data-effect="lists"]').check();
  await page.emulateMedia({reducedMotion:"reduce"});
  // Chromium acknowledges emulation before the MediaQueryList change event.
  // Wait for the app to apply the preference before mutating the next list.
  await page.waitForFunction(()=>matchMedia("(prefers-reduced-motion: reduce)").matches&&
    document.documentElement.dataset.motionLevel==="off");
  assert.equal(await listAction([1,2,3,4,5]),0,"OS reduced motion");
  const summary=page.locator("#menus summary");
  await summary.click();
  await page.locator("#menus [data-placement]:popover-open").waitFor();
  await page.setViewportSize({width:320,height:620});
  await summary.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{const b=document.querySelector("#menus [data-placement]").getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight});
  await page.keyboard.press("Escape");assert(await summary.evaluate(e=>document.activeElement===e&&!e.parentElement.open));
  assert.deepEqual(errors,[]);
  console.log("PASS creator tools: lazy local modules, drag and numeric sync, MP4 with AAC, literal captions, sticker preflight, story JPEG layers, list opt-out, reduced motion, small-screen floating menu");
 }catch(e){
   console.error(errors,(await page.locator("body").innerText()).slice(0,1800));
   if(process.env.SN_SHOTS)await page.screenshot({path:path.resolve(process.env.SN_SHOTS,"creator-failure.png"),fullPage:true});
   throw e;
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
