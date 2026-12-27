// Run after make web. Real Chromium media playback with fixture APIs only.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const path=require("node:path"),fs=require("node:fs"),assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const root=path.resolve(__dirname,"../static");
const me={id:1,username:"user",first_name:"Татьяна",last_name:"Иванова"},other={...me,id:2,username:"other",first_name:"Алина"};
const created_at="2025-09-01T12:00:00Z";
const makeVideo=n=>{
 const id="11111111-1111-4111-8111-11111111111"+n;
 return {id,title:"Клип "+n,description:"0:00 Введение\n0:02 Глава вторая\n0:17 За пределами",status:"ready",created_at,views:3,duration_sec:4,mp4_url:"/video/"+id+"/720p.mp4",qualities:["720p"],mp4_sources:{},hls_url:"",poster_url:""};
};
const videos=[makeVideo(1),makeVideo(2)];
const posts=videos.map((v,i)=>({id:i+1,created_at,text:v.title,author:i?other:me,videos:[v],comments_count:2,likes_count:i,tracks:[],recommendation_reason:"По вашим интересам"}));
const comments=[1,2].map(id=>({id,post_id:1,author:other,created_at,text:"Момент 0:02",likes_count:id,replies_count:0}));
const tmp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"journey-"));
const sample=path.join(tmp,"clip.mp4");
execFileSync(process.env.FFMPEG_EXE||"ffmpeg",["-loglevel","error","-f","lavfi","-i","testsrc2=size=180x320:rate=24","-f","lavfi","-i","sine=frequency=440","-t","4","-c:v","libx264","-threads","1","-c:a","aac","-movflags","+faststart",sample]);
const fixture=fs.readFileSync(sample);
fs.unlinkSync(sample);fs.rmdirSync(tmp);
const calls=[];
const shell=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
${["styles","mobile-layout","social-polish","clips","profile-showcase","mango-ui"].map(f=>'<link rel=stylesheet href="/'+f+'.css">').join("")}
<div class="topbar"><div class="topbar-in"></div></div><div class="layout"><aside></aside><main class="content"></main></div><div class="tabbar"></div>
<script type=module>
 import {h,render} from "/vendor/preact/index.js";
 import {setMe} from "/app/session.js";
 import {VideoHub} from "/app/videohub.js";
 import {ClipsPage} from "/app/clips.js";
 setMe(${JSON.stringify(me)});
 render(h(location.pathname==="/clips"?ClipsPage:VideoHub,{userId:1}),document.querySelector("main"))
</script>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true});
 const page=await browser.newPage({viewport:{width:390,height:844}});
 page.setDefaultTimeout(7000);
 const errors=[];
 page.on("pageerror",e=>{console.error(e);errors.push(e.message)});
 await page.route("**/*",async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  const json=json=>route.fulfill({json});
  if(p==="/clips"||p==="/videos")return route.fulfill({contentType:"text/html",body:shell});
  if(p.startsWith("/api/v1/")){
   calls.push([req.method(),p,req.postData()]);
   const v=videos.find(v=>p.includes(v.id));
   if(p.endsWith("/clips"))return json({items:url.searchParams.get("rank")==="watch"?posts:posts.slice().reverse(),next_cursor:null});
   if(p.endsWith("/video-feed"))return json({items:posts,next_cursor:null});
   if(p.endsWith("/reactions"))return json({likes_count:1});
   if(p.endsWith("/comments"))return json({items:comments,next_cursor:null});
   if(p.endsWith("/experience"))return json({video:v,can_edit:v===videos[0],publication:posts.find(x=>x.videos[0]===v),position:0,caption_status:"ready",captions:"WEBVTT\n\n00:00:00.000 --> 00:00:04.000\nАвтоматический текст\n"});
   if(p.endsWith("/summary"))return json({text:"Тестовый конспект"});
   if(p.endsWith("/saved"))return json({saved:false});
   if(p.endsWith("/users/1/videos"))return json({items:videos});
   if(p.endsWith("/edit-media"))return json({id:"new"});
   if(v)return json(v);
   return json({items:[],next_cursor:null});
  }
  if(p.endsWith(".mp4")){
   const from=req.headers().range?.match(/^bytes=(\d+)-/)?.[1];
   if(from!==undefined)return route.fulfill({status:206,headers:{"Content-Range":"bytes "+from+"-"+(fixture.length-1)+"/"+fixture.length,"Accept-Ranges":"bytes"},contentType:"video/mp4",body:fixture.subarray(+from)});
   return route.fulfill({contentType:"video/mp4",body:fixture});
  }
  const local=process.env.VIDEO_MODULE_ROOT&&path.resolve(process.env.VIDEO_MODULE_ROOT,"."+p);
  const file=local&&local.startsWith(path.resolve(process.env.VIDEO_MODULE_ROOT)+path.sep)&&fs.existsSync(local)?local:path.resolve(root,"."+p);
  if(!file.startsWith(root+path.sep)&&file!==local)return route.abort();
  if(!fs.existsSync(file))return route.fulfill({status:404});
  return route.fulfill({path:file,contentType:p.endsWith(".css")?"text/css":"text/javascript"});
 });
 try{
  const go=p=>page.goto("http://localhost"+p),button=name=>page.getByRole("button",{name,exact:true});
  const previousCalls=calls.length;
  await page.addInitScript(()=>Object.defineProperty(navigator,"connection",{configurable:true,value:Object.assign(new EventTarget(),{saveData:false,effectiveType:"4g"})}));
  await go("/clips");
  await page.waitForFunction(()=>document.querySelector("video")?.paused===false);
  assert.equal(await page.locator(".clip-card").first().getAttribute("aria-label"),"Клип 1");
  await page.locator(".sn-clip-cc").waitFor();
  assert.equal(calls.slice(previousCalls).filter(x=>x[1].endsWith("/video-feed")).length,0);
  await page.waitForFunction(()=>document.querySelectorAll('.clip-card video[preload="metadata"]').length===1);
  assert.equal(await page.locator(".clip-card video").nth(1).getAttribute("preload"),"metadata");
  await page.evaluate(()=>{navigator.connection.saveData=true;navigator.connection.dispatchEvent(new Event("change"))});
  await page.waitForFunction(()=>!document.querySelector('.clip-card video[preload="metadata"]'));
  for(const [width,height] of [[320,568],[390,844],[1280,850]]){
   await page.setViewportSize({width,height});
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const fit=await page.evaluate(()=>({width:document.documentElement.scrollWidth<=innerWidth,buttons:[...document.querySelectorAll(".clip-actions button:enabled")].every(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))})}));
   assert.deepEqual(fit,{width:true,buttons:true},"viewport "+width+" "+JSON.stringify(fit));
  }
  await page.setViewportSize({width:390,height:844});
  // Only the active clip can show a preview or offer a remix of a video we own.
  await page.locator(".clip-peek").waitFor();
  assert.equal(await page.locator(".clip-remix").getAttribute("href"),"/videos?tab=mine&remix="+videos[0].id);
  await button("Субтитры").click();
  await page.locator(".sn-clip-lines").getByText("Автоматический текст").waitFor();
  await page.locator(".clip-play").first().dblclick();
  await page.waitForFunction(()=>document.querySelector('[aria-label="Нравится"]').getAttribute('aria-pressed')==='true');
  await page.locator(".clip-play").first().dblclick();
  assert.equal(calls.filter(c=>c[1].endsWith("/reactions")).length,1);
  assert.equal(await page.locator("video").first().evaluate(v=>v.paused),false);
  await page.locator(".clip-play").first().click();
  await page.waitForFunction(()=>document.querySelector("video").paused);
  await button("Комментарии к клипу").click();
  await button("Закрыть комментарии").click();
  await page.locator(".clips-comments-dialog[open]").waitFor({state:"detached"});
  await page.waitForFunction(()=>document.querySelector("video").preload==="auto");
  assert(await page.locator("video").first().evaluate(v=>v.paused));
  await page.locator(".clip-play").first().click();
  await page.waitForFunction(()=>!document.querySelector("video").paused);
  await button("Сохранить в закладки").click();
  await button("Убрать из закладок").click();
  await button("Сохранить в закладки").waitFor();
  assert.deepEqual(calls.filter(c=>c[1].endsWith("/bookmarks/post/1")).map(c=>c[0]),["PUT","DELETE"]);
  await button("Следующий клип").click();
  await page.waitForFunction(()=>document.querySelectorAll(".clip-card video")[1].preload==="auto"&&!!document.querySelector(".sn-clip-cc"));
  assert.equal(await page.locator(".clip-remix").count(),0);
  await button("Предыдущий клип").click();
  await page.locator(".clip-remix").waitFor();
  await page.locator(".clip-peek").click();
  await page.locator(".clips-comments-dialog[open]").waitFor();
  await page.waitForFunction(()=>document.querySelector("video").paused);
  await button("Закрыть комментарии").click();
  await button("Комментарии к клипу").click();
  const sheet=page.locator(".clips-comments-dialog[open]");
  await sheet.getByLabel("Сортировка комментариев").selectOption("popular");
  assert.equal(await sheet.locator(".comment").first().getAttribute("id"),"comment-2");
  await sheet.locator("#comment-1").getByText("Закрепить у меня").click();
  assert.equal(await sheet.locator(".comment").first().getAttribute("id"),"comment-1");
  await sheet.locator(".video-timecode").first().click();
  await page.waitForFunction(()=>document.querySelector("video").currentTime>=2&&!document.querySelector("video").paused);
  await go("/videos?tab=subscriptions");
  await page.locator(".video-creators").getByText("Алина Иванова").click();
  assert.equal(await page.locator(".hub-video-grid .video-card").count(),1);
  await go("/videos?video="+videos[0].id+"&t=1");
  await page.locator(".video-chapters").waitFor();
  await page.waitForFunction(()=>Math.abs(document.querySelector(".video-stage video").currentTime-1)<.1);
  assert.equal(await page.locator(".video-chapters button").count(),2);
  await page.locator(".video-pin-note").waitFor();
  await button("Текст").click();await page.locator(".sn-transcript").getByText("Автоматический текст").waitFor();
  await page.keyboard.press("Escape");
  await button("Пересказ").click();
  assert(!calls.some(c=>c[1].endsWith("/summary")));
  await button("Создать пересказ").click();await page.getByText("Тестовый конспект").waitFor();
  await page.keyboard.press("Escape");
  await page.locator(".video-chapters button").last().click();
  await page.waitForFunction(()=>document.querySelector(".video-stage video").currentTime>=2);
  await page.locator(".video-up-next-item").click();
  await page.locator(".video-watch-details h2").getByText("Клип 2").waitFor();
  await go("/videos?tab=mine&remix="+videos[1].id);
  const form=page.locator(".clip-workshop");
  await form.getByLabel("Основное видео").selectOption(videos[0].id);
  assert.equal(await form.getByLabel("Второе видео").inputValue(),videos[1].id);
  await button("Создать клип").click();
  await form.getByText("Клип отправлен",{exact:false}).waitFor();
  assert.equal(JSON.parse(calls.find(c=>c[1].endsWith("/edit-media"))[2]).second_video,videos[1].id);
  await form.getByLabel("Монтаж").selectOption("original");
  await form.getByLabel("Конец, с").fill("1.5");
  await button("Записать ремикс").click();
  const download=page.waitForEvent("download");
  await form.getByText("Скачать ремикс").click();
  const output=await (await download).path();
  const streams=execFileSync(process.env.FFPROBE_EXE||"ffprobe",["-loglevel","error","-show_entries","stream=codec_type","-of","csv=p=0",output],{encoding:"utf8"});
  assert.match(streams,/video/);assert.match(streams,/audio/);
  assert.equal(calls.filter(c=>c[1].endsWith("/edit-media")).length,1);
  assert.deepEqual(errors,[]);
  console.log("PASS clips ranking, subscription filter, playback, breakpoints, comments, private pins, transcript, summary consent, chapter seek, next video, duet and local WebM with audio");
 }catch(e){console.error((await page.locator("body").innerText()).slice(-1200));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
