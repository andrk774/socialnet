// Run after make web. Only synthetic, local responses are served to Chromium.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const root=path.resolve(process.env.STATIC_ROOT||path.join(__dirname,"../static"));
const app=path.resolve(process.env.ACTIVITY_APP||path.join(root,"app"));
const view='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/entry.css"><link rel="stylesheet" href="/activity-center.css"><main style="max-width:680px;padding:10px"><sn-activity></sn-activity></main>';
const base="https://activity.test";
async function boot(){
  const {startActivity,activityExport}=await import("/app/activity-center.js");
  const {api}=await import("/app/api.js");
  window.api=api;window.snapshot=activityExport;
  window.requests=[];window.search=false;window.account=31;window.clears=0;
  window.addEventListener("sn:activity-clear",()=>window.clears++);
  const get=async path=>{
    window.requests.push(path);
    if(path==="/users/me")return {id:window.account,search_history_enabled:window.search};
    if(path==="/users/me/authorized-apps")return {items:[{name:"Мой сервис",app_id:91,scopes:window.scopes||["feed.read"],granted_at:"2025-05-05T10:00:00Z"}]};
    if(path.startsWith("/users/me/statistics?"))return {items:[
      {kind:"post",id:71,text:"Текст вне журнала",created_at:new Date().toISOString(),likes:2,comments:1},
      {kind:"post",id:72,created_at:new Date().toISOString(),likes:0,comments:0},
      {kind:"story",id:5,created_at:new Date().toISOString(),viewers:12}
    ]};
    if(path==="/search/history"){
      if(window.delay)await new Promise(resolve=>window.release=resolve);
      return {items:[{query:"личный поиск <img src=x>",created_at:new Date().toISOString()}]};
    }
    throw Error("unexpected read "+path);
  };
  window.start=n=>{window.account=n;startActivity(n,undefined,get);};
  window.start(31);
  // Deterministic media playhead and wall clock. No audio or video leaves this page.
  let now=Date.now();
  Date.now=()=>now;
  window.advance=n=>{now+=n;};
  window.route=p=>{history.pushState({},"",p);dispatchEvent(new Event("sn-navigate"));};
  window.playFixture=(emitter)=>{
    const v=emitter;
    Object.defineProperty(v,"paused",{value:false,configurable:true});
    Object.defineProperty(v,"currentTime",{value:0,writable:true,configurable:true});
    const move=(kind,to,elapsed)=>{window.advance(elapsed);v.currentTime=to;v.dispatchEvent(new Event(kind));};
    move("playing",0,100);
    move("timeupdate",1,1000);
    move("seeking",25,5000);
    move("playing",25,1000);
    move("timeupdate",26,1000);
    move("pause",26,500);
    move("playing",26,1000);
    move("timeupdate",27,1000);
    move("ended",27,100);
  };
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{
    for(const width of [320,1200]){
      const page=await browser.newPage({viewport:{width,height:840},colorScheme:width===320?"light":"dark"});
      const errors=[],network=[];
      page.setDefaultTimeout(4000);
      page.on("pageerror",e=>errors.push(e.message));
      page.on("dialog",d=>d.accept());
      await page.route("**/*",route=>{
        const req=route.request(), u=new URL(req.url()),p=u.pathname;
        if(u.origin!==base)return route.abort();
        if(p==="/")return route.fulfill({contentType:"text/html",body:view});
        if(["/activity-center.css","/entry.css"].includes(p))return route.fulfill({path:path.join(root,p)});
        if(/^\/app\/[a-z-]+\.js$/.test(p))return route.fulfill({path:path.join(app,path.basename(p))});
        if(p.startsWith("/api/v1/")){
          network.push(p);
          if(p==="/api/v1/posts/666/reactions")return route.fulfill({status:400,json:{error:{code:"bad",message:"rejected"}}});
          return route.fulfill({json:{id:77}});
        }
        return route.abort();
      });
      await page.goto(base);await page.evaluate(boot);
      const body=page.locator("sn-activity"), click=name=>body.getByRole("button",{name,exact:true}).first().click();
      const has=s=>body.getByText(s,{exact:false}).first().waitFor();
      const snap=()=>page.evaluate(()=>window.snapshot());
      assert.equal(await page.evaluate(()=>document.hasFocus()),true);
      await page.evaluate(async()=>{
        window.route("/clips");
        await window.api("PATCH","/users/me",{first_name:"до согласия"});
      });
      assert.deepEqual(await page.evaluate(()=>window.requests),[]);
      assert.deepEqual(await page.evaluate(()=>Object.keys(localStorage)),[]);
      await click("Показать данные");
      await click("Поиск");await has("Сохранение запросов отключено");
      assert.equal(await page.evaluate(()=>window.requests.includes("/search/history")),false);
      await click("Включить историю");await click("Обзор");
      await page.evaluate(async()=>{
        window.route("/im/81?query=секрет");
        const chat=document.createElement("audio");document.body.append(chat);window.playFixture(chat);
        window.route("/clips");
        const card=document.createElement("article");card.dataset.clip="42:vid-08";card.setAttribute("aria-label","Облака");
        const video=document.createElement("video");card.append(video);document.body.append(card);
        window.playFixture(video);window.playFixture(video);
        window.route("/videos");
        const figure=document.createElement("figure");figure.className="video";document.body.append(figure);
        const v=document.createElement("video");v.preload="none";v.src="/video/id-77/movie.mp4?token=секрет";figure.append(v);
        window.playFixture(v);figure.remove();card.remove();chat.remove();
        window.route("/music");
        const audio=new Audio();
        window.snActivityMusic(audio,"track-07","Трио","Утро");
        window.playFixture(audio);
        window.route("/edit");
        await window.api("PATCH","/users/me",{email:"секрет",status_text:"секрет"});
        await window.api("PUT","/users/me/avatar",{media_id:"секрет"});
        await window.api("PUT","/users/me/profile-sections/beliefs",{about:"секрет"});
        await window.api("POST","/posts/666/reactions",{}).catch(()=>{});
        await window.api("POST","/posts/71/reactions",{});
        await window.api("PUT","/bookmarks/post/71");
        await window.api("PUT","/posts/71/share");
        await window.api("POST","/posts/71/view");
        await window.api("POST","/posts/71/comments",{text:"секрет"});
        for(let i=0;i<5;i++)await window.api("POST","/posts",{text:"секрет"});
        window.advance(3000);window.route("/settings?tab=activity");
      });
      const data=await snap();
      const events=k=>data.events.filter(e=>e.type===k);
      assert.equal(events("reaction").length,1);
      assert.equal(events("profile").length,3);
      assert.equal(events("publish").length,5);
      assert.deepEqual(events("clip").map(e=>e.ms),[3000,3000]);
      assert.deepEqual(events("video").map(e=>e.ms),[3000]);
      assert.deepEqual(events("music").map(e=>e.ms),[3000]);
      assert.doesNotMatch(JSON.stringify(data),/секрет|666|query|token|beliefs/);
      await click("Обновить");await has("5 публикаций за минуту");await has("3 изменения профиля");await body.locator(".sn-ac-chart").waitFor();
      const before=data.events.filter(e=>e.type==="time").reduce((s,e)=>s+e.ms,0);
      await page.evaluate(()=>{window.dispatchEvent(new Event("blur"));window.advance(11000);window.dispatchEvent(new Event("focus"));});
      await click("Обновить");
      assert.equal((await snap()).events.filter(e=>e.type==="time").reduce((s,e)=>s+e.ms,0),before);
      await click("Медиа");await has("Трио — Утро");await has("Облака");
      assert.equal(await body.locator("dt").filter({hasText:"Повторные просмотры"}).locator("..").locator("dd").innerText(),"1");
      await click("Действия");await has("Реакция · №71");
      await click("Публикации");await has("50%");await has("2 реакц.");
      await click("Профиль");await has("Фото профиля");
      await page.evaluate(()=>window.scopes=["feed.read","posts.write"]);
      await click("Приложения и права");await has("Разрешения изменились");await has("posts.write");
      await page.evaluate(async()=>{await window.api("DELETE","/users/me/authorized-apps/91");});
      assert.equal((await snap()).events.at(-1).type,"revoke");
      await page.evaluate(()=>window.search=true);await click("Поиск");await has("личный поиск");
      assert.equal(await body.locator("img").count(),0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(process.env.ACTIVITY_SHOTS)await page.screenshot({path:path.join(process.env.ACTIVITY_SHOTS,"history-"+width+".png"),fullPage:true});
      const [download]=await Promise.all([page.waitForEvent("download"),click("Скачать JSON")]);
      const file=fs.readFileSync(await download.path(),"utf-8");
      assert.doesNotMatch(file,/личный поиск|Текст вне журнала|секрет/);
      assert.equal(JSON.parse(file).enabled,true);
      await click("Скрыть данные");assert.doesNotMatch(await body.innerText(),/личный поиск|Мой сервис/);
      await click("Показать данные");
      await page.evaluate(()=>{window.delay=true;window.pending=window.snActivityAction("POST","/posts/99/comments");});
      await click("Поиск");await page.waitForFunction(()=>!!window.release);
      await page.evaluate(()=>{window.start(32);window.release();});
      await click("Показать данные");await click("Включить историю");
      await page.evaluate(()=>window.pending());
      assert.equal((await snap()).events.filter(e=>e.type==="comment").length,0);
      assert.doesNotMatch(await body.innerText(),/личный поиск|Трио|Облака/);
      await page.evaluate(()=>{window.start(null);});
      assert.equal(await body.innerText(),"");assert.equal(await snap(),null);
      await page.evaluate(()=>{window.advance(8*86400000);window.start(31);});
      await click("Показать данные");await body.getByLabel("Срок хранения истории").selectOption("7");
      assert.equal((await snap()).events.some(e=>e.type==="clip"),false);
      await click("Отключить и очистить");
      assert.equal(await page.evaluate(()=>localStorage.getItem("sn.activity.v2.31")),null);
      assert.equal(await page.evaluate(()=>window.clears),1);
      assert.equal(await page.evaluate(()=>localStorage.getItem("sn.activity.v2.32")!==null),true);
      assert.deepEqual(errors,[]);
      assert.equal(network.length,16);
      await page.close();
      console.log("PASS",width,"activity, media, opt-in, TTL, grants, search, API, JSON, isolation");
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
