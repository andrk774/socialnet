const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const root=path.resolve(__dirname,"../static");
const media=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/static/entry.css"><main></main><script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {MusicLyrics} from "/static/app/musiclyrics.js";
import {VideoTranscript} from "/static/app/videotranscript.js";
import {setMe} from "/static/app/session.js";
import * as model from "/static/app/learn-model.js";
window.model=model;
setMe({id:3});
render(h("div",{},h(MusicLyrics,{id:"example",title:"Sample",artist:"Test",seek:s=>window.seek=s,elapsed:0}),
 h(VideoTranscript,{cues:[{from:12,text:"Listen to me"}],duration:String,seek:s=>window.seek=s})),document.querySelector("main"));
</script>`;

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 const errors=[];
 try{
  for(const width of [320,390,1200]){
   let owner=3,offline=false,conflict=true,requests=0;
   const records={};
   function current(){
    return records[owner]??={owner,revision:0,profile:{lessons:{},words:[],days:[],team:false},friendDays:0};
   }
   const page=await browser.newPage({viewport:{width,height:900},hasTouch:width<700,reducedMotion:"reduce",serviceWorkers:"block"});
   page.setDefaultTimeout(6000);
   page.on("pageerror",e=>errors.push(e.message));
   await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!=="https://learn.test")return route.abort();
    if(p==="/learn")return route.fulfill({path:path.join(root,"index.html")});
    if(p==="/media")return route.fulfill({contentType:"text/html",body:media});
    const f=path.resolve(root,p.replace(/^\/static\//,""));
    if(f.startsWith(root+"/")&&path.extname(f)&&fs.existsSync(f))return route.fulfill({path:f});
    if(p==="/api/v1/users/me/learn"){
      if(offline)return route.abort();
      if(req.method()==="PUT"){
       const data=req.postDataJSON();
       assert.equal(data.owner,owner);
       if(conflict){
        conflict=false;current().profile.words.push("remote");current().revision++;
       }
       if(data.revision!==current().revision)return route.fulfill({status:409,json:{error:{code:"stale_progress",message:"retry"}}});
       records[owner]={...data,revision:data.revision+1,friendDays:data.profile.team?2:0};
      }
      return route.fulfill({json:current()});
    }
    if(p==="/api/v1/ai/generate"){
      requests++;
      const prompt=req.postDataJSON().prompt;
      assert.ok(!prompt.includes("remote")&&!prompt.includes("dictionary")&&prompt.includes("срок хранения"));
      return route.fulfill({status:503,json:{error:{code:"unavailable",message:"offline"}}});
    }
    const payload={
      "/auth/refresh":{access_token:"test"},
      "/users/me":{id:owner,first_name:"Тест",last_name:"Пример",email_verified:true,username:"example",permissions:[]},
      "/feed/preferences":{topics:[],hidden_topics:[],hidden_authors:[],hidden_words:[],onboarding_done:true},
      "/feed/news/preferences":{sources:[],enabled:false},
      "/tracks/example/lyrics":{text:"Hello to me",cues:[{ms:4800,line:"Hello to me"}]}
    };
    return route.fulfill({json:payload[p.slice(7)]||{items:[]}});
   });
   const main=page.locator(".ml");
   const click=(name)=>main.getByRole("button",{name,exact:typeof name==="string"}).click();
   const fit=async()=>assert.ok(await main.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth+1),"width "+width);
   const screenshot=async key=>{
    if(process.env.AXE_PATH&&width===390){
      if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({path:process.env.AXE_PATH});
      const violations=await page.evaluate(async()=> (await window.axe.run(".ml")).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]));
      assert.deepEqual(violations,[],key+" "+JSON.stringify(violations).slice(0,500));
    }
    if(process.env.LEARN_SHOTS)await page.screenshot({path:path.join(process.env.LEARN_SHOTS,key+"-"+width+".png")});
   };
   await page.goto("https://learn.test/learn");
   await main.getByText("Сохранено в SocialNet").waitFor();
   assert.equal(await main.locator(".ml-unit").count(),6);
   await fit();await screenshot("course");
   await click("Лаборатория");
   await main.getByText(/Подходящих источников нет/).waitFor();
   await main.getByLabel("Учитывать синонимы").check();
   await main.locator(".ml-feedback").getByText("Резервная копия хранится семь дней.").waitFor();
   await main.getByLabel("Запрос").selectOption({label:"бонусы"});
   await main.getByText(/Подходящих источников нет/).waitFor();
   await main.getByLabel(/Роль сотрудника/).check();
   await main.getByText("Премии согласует директор.").waitFor();await fit();
   await click("Резервная копия хранится семь дней.");
   await main.getByText(/Это подлинная/).waitFor();await click("Поменять порядок");
   await click("Версии файла доступны тридцать дней.");await main.getByText(/Верно. В этой фразе/).waitFor();
   await page.emulateMedia({colorScheme:"dark"});await fit();await screenshot("lab-dark");
   await page.emulateMedia({colorScheme:"light"});
   await click("AI Engineer");await click(/Начать урок/);
   await click(/Повысить температуру/);
   await main.getByText(/Правильный ответ/).waitFor();
   assert.equal(requests,0);
   await fit();await screenshot("exercise");
   await click(/Попросить пример/);await main.getByText(/ИИ сейчас недоступен/).waitFor();
   assert.equal(requests,1);
   await click(/Дальше/);await click("Версии доступны 30 дней");await click(/Дальше/);
   await click(/Уточнить, что цена/);await click("Завершить урок");
   await main.getByText(/Результат · 2 из 3/).waitFor();
   await main.getByText("Сохранено в SocialNet").waitFor();
   assert.equal(current().profile.lessons["ai-grounding"].best,2);
   assert.deepEqual(current().profile.words,["remote"]);
   await click("К курсам");await main.getByText(/Повторить урок/).waitFor();
   await main.getByLabel(/Учитывать мои дни/).check();
   await main.getByText(/Друзья 2/).waitFor();
   await click("Английский");assert.equal(await main.locator(".ml-unit").count(),4);
   await click(/Начать урок/);await click("Доброе утро!");await click(/Дальше/);
   await click("My name is Alex.");await click(/Дальше/);await click("Приятно познакомиться.");
   await click("Завершить урок");await main.getByText(/Результат · 3 из 3/).waitFor();
   await main.getByText("Сохранено в SocialNet").waitFor();
   assert.equal(current().profile.lessons["en-start"].level,1);
   assert.equal(current().profile.days.length,1);
   await click("К курсам");
   await click("Словарь");
   offline=true;
   await main.getByLabel("Слово или фраза").fill("dictionary");
   await click("Добавить");await main.getByText(/Нет синхронизации/).waitFor();await fit();
   assert.deepEqual(current().profile.words,["remote"]);
   offline=false;await page.evaluate(()=>window.dispatchEvent(new Event("online")));
   await main.getByText("Сохранено в SocialNet").waitFor();
   assert.deepEqual(current().profile.words,["dictionary","remote"]);
   await page.reload();await main.getByText("Сохранено в SocialNet").waitFor();await click("Словарь");
   await main.getByText("dictionary",{exact:true}).waitFor();
   await click("Удалить dictionary");await main.getByText("Сохранено в SocialNet").waitFor();
   assert.deepEqual(current().profile.words,["remote"]);
   owner=4;
   await page.reload();await main.getByText("Сохранено в SocialNet").waitFor();await click("Словарь");
   assert.equal(await main.locator(".ml-word").count(),0);
   owner=3;
   await page.goto("https://learn.test/media");
   for(const [source,word,seek] of [["песне","Hello",4.8],["видео","Listen",12]]){
    const row=page.locator(".ml-media").filter({hasText:"Учить слова по "+source});
    await row.locator("summary").click();
    await row.getByText("Послушать фрагмент").click();assert.equal(await page.evaluate(()=>window.seek),seek);
    await row.getByRole("button",{name:word,exact:true}).click();
    await row.getByText("Верно!").waitFor();await row.getByText("В словарь · "+word).click();
    await page.waitForFunction(()=>window.model.readLearn(3).message==="Сохранено в SocialNet");
    assert.ok(current().profile.words.includes(word));
   }
   assert.deepEqual(await page.evaluate(()=>{
    const m=window.model,day="2026-01-01",r={best:3,day,level:2};
    return [m.streak(["2025-12-31",day],"2026-01-02"),m.due(r,"2026-01-03"),m.due(r,"2026-01-04")];
   }),[2,false,true]);
   assert.equal(requests,1);assert.deepEqual(errors,[]);
   console.log("Mango Learn passed",width);await page.close();
  }
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
