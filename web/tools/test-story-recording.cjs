// Run after web build with STORY_QA_PORTRAIT pointing to the MediaPipe test asset
// https://storage.googleapis.com/mediapipe-assets/portrait.jpg . No live camera or user uploads.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"../static"), origin="https://fixture.test";
const sample=fs.readFileSync(process.env.STORY_QA_PORTRAIT);
assert.equal(require("node:crypto").createHash("sha256").update(sample).digest('hex'),'a6f11efaa834706db23f275b6115058fa87fc7f14362681e6abe14e82749de3e');
const output=process.env.QA_OUTPUT||require('node:os').tmpdir();
async function test(browser,webm){
 const page=await browser.newPage({viewport:{width:390,height:844},acceptDownloads:true});
 const errors=[],created=[];
 let uploads=0,retry=false,allow=false;
 page.on("pageerror",e=>errors.push(e.message));
 page.setDefaultTimeout(14000);
 await page.route("**/*",r=>{
  const req=r.request(),url=new URL(req.url()),p=url.pathname;
  if(url.origin!==origin)return r.abort();
  if(p==="/")return r.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/static/entry.css"><main></main>'});
  if(p==="/fixture.jpg")return r.fulfill({contentType:"image/jpeg",body:sample});
  if(p==="/api/v1/stories/video"){
   uploads++;
   assert.ok(allow);
   assert.match(req.postDataBuffer().toString('latin1',0,800),/name="auto_captions"\r\n\r\nfalse/);
   return r.fulfill({status:202,json:{id:"only-story",status:"processing"}});
  }
  if(p==="/api/v1/videos/only-story"){
   if(!retry){retry=true;return r.fulfill({status:503,json:{message:"Проверка повтора"}})}
   return r.fulfill({json:{id:"only-story",status:"ready"}});
  }
  if(p==="/api/v1/stories"){created.push(req.postDataJSON());return r.fulfill({status:201,json:{id:42}})}
  if(p.startsWith("/api/v1/")){
   if(req.method()!=="GET")errors.push("unexpected write "+p);
   return r.fulfill({json:{items:[]}});
  }
  const f=path.resolve(root,p.replace(/^\/static\//,""));
  if(!f.startsWith(root+path.sep)||!fs.existsSync(f))return r.abort();
  return r.fulfill({path:f,...(p.endsWith(".mjs")?{contentType:"text/javascript"}:{})});
 });
 try{
  await page.goto(origin);
  await page.evaluate(async webm=>{
   const {render,h}=await import('/static/vendor/preact/index.js');
   const {Stories}=await import('/static/app/stories.js');
   const {setMe}=await import('/static/app/session.js');
   setMe({id:12,first_name:"Тест",last_name:"",username:"qa"});
   const image=new Image();image.src='/fixture.jpg';await image.decode();
   const c=document.createElement("canvas"),ctx=c.getContext('2d');c.width=640;c.height=480;
   window.pos=0;
   function frame(){ctx.fillStyle="#111";ctx.fillRect(0,0,640,480);ctx.drawImage(image,window.pos,0,384,480)}
   frame();window.redraw=setInterval(frame,40);
   window.cameras=[];
   navigator.mediaDevices.getUserMedia=async options=>{
    if(options.audio!==false)throw Error("unexpected microphone");
    const stream=c.captureStream(24);cameras.push(stream);return stream;
   };
   if(webm){
    const supported=MediaRecorder.isTypeSupported.bind(MediaRecorder);
    MediaRecorder.isTypeSupported=type=>type.startsWith("video/webm")&&supported(type);
   }
   render(h(Stories,{composerOnly:true}),document.querySelector("main"));
  },webm);
  const button=name=>page.getByRole("button",{name,exact:true});
  await button("Камера и маски").click();
  await button("Записать видео").click();
  await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  await page.waitForFunction(()=>cameras.length===1&&!cameras[0].active);
  assert.equal(await page.getByLabel("Предпросмотр видеоистории").count(),0);
  await page.getByLabel("Подпись",{exact:true}).fill("Личный черновик");
  await button("Камера и маски").click();
  await button("Записать видео").click();
  await page.evaluate(async()=>{
   const {setMe}=await import('/static/app/session.js');
   setMe({id:13,first_name:"Другой",last_name:"",username:"qa2"});
  });
  await page.waitForFunction(()=>cameras.length===2&&!cameras[1].active);
  assert.equal(await page.getByLabel("Подпись",{exact:true}).inputValue(),"");
  assert.equal(uploads,0);
  await button("Камера и маски").click();
  // Use the same gold range as in the decoded frames. Vector gradients
  // have no constant RGB value. Check the bare fixture before enabling the mask.
  const halo=right=>{
   const el=document.querySelector("canvas"),ctx=el.getContext('2d');
   if(el.width!==640)return false;
   const pixels=ctx.getImageData(right?320:0,0,320,100).data;
   let hit=0;
   for(let i=0;i<pixels.length;i+=4)if(pixels[i]>215&&pixels[i+1]>183&&pixels[i+2]<138&&pixels[i+1]-pixels[i+2]>75)hit++;
   return hit>60;
  };
  await page.waitForFunction(()=>document.querySelector("canvas")?.width===640);
  assert.equal(await page.evaluate(halo,false),false);
  await page.getByLabel("Маска камеры").selectOption("😇");
  await page.waitForFunction(halo,false);
  assert.equal(await page.evaluate(halo,true),false);
  await button("Записать видео").click();
  await button("Отменить запись").click();
  await button("Записать видео").click();
  await page.waitForTimeout(850);
  await page.evaluate(()=>window.pos=255);
  await page.waitForFunction(halo,true);
  await button("Завершить запись").click();
  const preview=page.getByLabel("Предпросмотр видеоистории");
  await preview.waitFor();
  assert.ok(await page.evaluate(()=>cameras.every(c=>!c.active)));
  assert.equal(uploads,0);assert.equal(created.length,0);
  const wait=page.waitForEvent('download');
  await page.getByText("Сохранить видео на устройство").click();
  const file=await wait;
  const local=path.join(output,"qa-"+file.suggestedFilename());
  await file.saveAs(local);
  const info=JSON.parse(execFileSync("ffprobe",["-v","error","-of","json","-show_format","-show_streams",local]));
  assert.ok(Number(info.format.duration)>=1&&Number(info.format.duration)<31);
  assert.deepEqual(info.streams.map(s=>s.codec_type),['video']);
  const frames=execFileSync('ffmpeg',['-v','error','-i',local,'-vf','fps=5,scale=320:240','-pix_fmt','rgb24','-f','rawvideo','-'],{maxBuffer:50*1024*1024});
  const centers=[];
  for(let j=0;j<frames.length;j+=320*240*3){
   let sum=0,n=0;
   for(let i=0;i<320*140;i++){
    const k=j+3*i;
    if(frames[k]>215&&frames[k+1]>183&&frames[k+2]<138&&frames[k+1]-frames[k+2]>75){sum+=i%320;n++}
   }
   if(n>15)centers.push(Math.round(sum/n));
  }
  assert.ok(centers.some((x,i)=>x<135&&centers.slice(i+1).some(y=>y>170)),JSON.stringify(centers));
  await page.getByLabel("Подпись",{exact:true}).fill("Запись");
  allow=true;
  await button("Опубликовать историю").click();
  await page.waitForFunction(()=>document.querySelector("form button.primary:not(:disabled)"));
  assert.equal(created.length,0);assert.equal(uploads,1);
  await button("Опубликовать историю").click();
  await preview.waitFor({state:"detached"});
  assert.equal(uploads,1);assert.equal(created.length,1);
  assert.equal(created[0].video_id,"only-story");assert.equal(created[0].music_id,undefined);
  assert.equal(created[0].photo_id,undefined);assert.equal(created[0].caption,"Запись");
  assert.deepEqual(errors,[]);
  console.log("PASS",file.suggestedFilename(),info.format.duration,centers.join(","),"cancel, moving halo in recorded frames, camera released, preview, private upload, retry without duplicate");
 }catch(e){
  console.error(errors,await page.locator('main').innerText().then(s=>s.slice(-480)));throw e
 }finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH||undefined});
 try{await test(browser,false);await test(browser,true)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
