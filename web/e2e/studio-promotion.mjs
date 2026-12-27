// Offline browser fixture. It never calls the live wallet, payment provider or video store.
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import path from "node:path";
const {chromium}=createRequire(import.meta.url)("playwright");
const root=fileURLToPath(new URL("../static/",import.meta.url));
const origin="http://localhost:39182";
const id="11111111-1111-4111-8111-111111111111";
const sample=process.argv[2]?await readFile(process.argv[2]):null;
const clip={id,owner_id:1,title:"Первый ролик",mp4_url:"/video/"+id+"/360p.mp4",status:"ready",audience:"everyone"};
const pageBody=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/discover.css"><link rel="stylesheet" href="/static/social-polish.css">
<main class="content" style="max-width:940px;margin:auto;padding:12px"></main><script type="module">
import {h,render} from '/static/vendor/preact/index.js';
import {setMe} from '/static/app/session.js';
import {AuthorStudio} from '/static/app/authorstudio.js';
import {LoyaltyPage} from '/static/app/discover.js';
setMe({id:1,username:'alice',first_name:'Алиса',last_name:''});
render(h(location.pathname==='/studio'?AuthorStudio:LoyaltyPage),document.querySelector('main'));
</script></html>`;
const browser=await chromium.launch();
try{
 const p=await browser.newPage({viewport:{width:360,height:780}});
 const errors=[],calls=[],posts=[];
 let terms={version:"v1/1",demo:true,starts_at:new Date(Date.now()-60000).toISOString(),ends_at:new Date(Date.now()+3600000).toISOString(),restriction:"Один профиль за сутки"};
 let draft={revision:0,data:{}}, captions="WEBVTT\n\n00:00.000 --> 00:01.000\nПервая строка",revision=1, stale=false;
 p.setDefaultTimeout(5000);
 p.on("pageerror",err=>errors.push(err.message));
 await p.route("**/*",async route=>{
   const req=route.request(), url=new URL(req.url()), name=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(name.startsWith("/static/")){
     const f=path.resolve(root,name.slice(8));
     if(!f.startsWith(root))return route.abort();
     const body=await readFile(f).catch(()=>null);
     if(!body)return route.fulfill({status:404});
     return route.fulfill({body,contentType:f.endsWith(".css")?"text/css":"application/javascript"});
   }
   if(name.startsWith("/video/"))return sample ? route.fulfill({body:sample,contentType:"video/mp4"}) : route.fulfill({status:204});
   if(!name.startsWith("/api/v1/"))return route.fulfill({body:pageBody,contentType:"text/html"});
   const api=name.slice(7),method=req.method(),body=req.postData()?req.postDataJSON():null;
   calls.push({api,method,body});
   const send=json=>route.fulfill({json});
   if(api==="/coin-promotion")return send(terms);
   if(api==="/coin-promotion/preview")return send(stale?{...terms,amount:999}:terms);
   if(api==="/author-studio")return send({followers:2,posts,videos:[{...clip,views:3,watched_seconds:60,reached_25:1,reached_50:0,reached_90:0}]});
   if(api==="/users/1/videos")return send({items:[clip]});
   if(api==="/post-drafts/personal"){
     if(method==="PUT")draft={revision:draft.revision+1,data:body.data};
     return send(draft);
   }
   if(api==="/videos/"+id+"/experience")return send({video:clip,can_edit:true,captions,captions_revision:revision});
   if(api==="/videos/"+id+"/captions"){
     if(body.revision!==revision)return route.fulfill({status:409,json:{error:{message:"Conflict"}}});
     captions=body.content;
     return send({ok:true,revision:++revision});
   }
   if(api==="/posts"){
     const published={...body,id:29,created_at:new Date().toISOString(),views:1,reactions:2,comments:0,saves:1};
     posts.push(published);return send(published);
   }
   return send({items:[]});
 });
 const click=name=>p.getByRole("button",{name,exact:true}).click();
 const fits=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Unexpected horizontal overflow");
 const promo=origin+"/loyalty?tab=promo";
 await p.goto(promo);
 await p.getByText(/Сумма не определена/).waitFor();
 assert.equal(await p.getByText(/\d+ монет/).count(),0);
 terms.amount=25;
 await click("Обновить условия");
 await p.getByText(/25 монет/).waitFor();
 const summary=await p.locator(".promo-terms").innerText();
 await fits();
 await click("К подтверждению");
 await p.getByRole("heading",{name:"Подтверждение условий"}).waitFor();
 assert.equal(await p.locator(".promo-terms").innerText(),summary);
 await click("Подтвердить демо");
 await p.getByText("Демонстрация завершена").waitFor();
 assert.equal(await p.locator(".promo-terms").innerText(),summary);
 stale=true;await p.reload();await click("К подтверждению");
 await p.getByRole("button",{name:"Обновить условия"}).waitFor();
 assert.equal(await p.locator(".promo-terms").count(),0);
 assert(!calls.some(r=>/wallet|purchase|payment/.test(r.api)));
 await p.goto(origin+"/studio");
 await p.locator("#composer-text").fill("Личный ролик");
 await p.getByLabel("Кто увидит запись").selectOption("only_me");
 await click("Видео");await click(clip.title);await click("Сохранить черновик");
 await p.getByText(/Черновик сохранён/).waitFor();
 assert.equal(draft.data.studio_video_guard,true);
 const beforeReload=draft.revision;
 await p.reload();
 await p.waitForFunction(()=>document.querySelector("#composer-text")?.value==="Личный ролик");
 assert.equal(await p.getByLabel("Кто увидит запись").inputValue(),"only_me");
 await p.getByText(/Черновик восстановлен из аккаунта/).waitFor();
 await p.locator(".studio-preview>summary").click();
 assert.match(await p.locator(".studio-preview>summary").innerText(),/Только я/);
 await p.locator(".studio-media summary").click();
 const video=p.locator(".studio-media video");
 assert.equal(await video.getAttribute("src"),clip.mp4_url);
 const input=p.getByLabel("Субтитры WebVTT");
 await input.fill("неверный заголовок");
 await p.getByText(/Нужна строка WEBVTT/).waitFor();
 assert(await p.getByRole("button",{name:"Сохранить субтитры"}).isDisabled());
 assert(!calls.some(c=>c.api.endsWith("/captions")));
 await click("Отменить правки");
 assert.equal(await input.inputValue(),captions);
 await p.getByLabel("Файл WebVTT",{exact:false}).setInputFiles({name:"updated.vtt",mimeType:"text/vtt",buffer:Buffer.from("WEBVTT\n\n00:00.000 --> 00:01.000\nВторая строка")});
 await click("Сохранить субтитры");
 await p.getByText(/Адрес видео остался прежним/).waitFor();
 assert.match(captions,/Вторая строка/);
 if(sample){
   await p.waitForFunction(()=>{
     const v=document.querySelector(".studio-media video");
     return v.readyState>0 && Array.from(v.textTracks).some(t=>t.cues?.[0]?.text==="Вторая строка");
   });
   await video.evaluate(v=>v.play());
   await p.waitForFunction(()=>document.querySelector(".studio-media video").currentTime>0);
   await video.evaluate(v=>v.pause());
 }
 assert.equal(await video.getAttribute("src"),clip.mp4_url);
 await fits();
 assert.equal(draft.revision,beforeReload,"reopening a draft should not write a second revision");
 await click("Опубликовать");
 await p.getByText("Запись № 29",{exact:false}).waitFor();
 await p.locator(".studio-result summary").first().click();
 await p.getByText(/По всему видео/).waitFor();
 assert.equal(posts[0].studio_video_guard,true);
 assert.equal(posts[0].audience,"only_me");
 assert.deepEqual(posts[0].video_ids,[id]);
 assert(!calls.some(c=>/\/(progress|view)$/.test(c.api)));
 await fits();
 await p.setViewportSize({width:1320,height:810});await fits();
 assert.deepEqual(errors,[]);
 console.log("PASS: private studio video draft, replacement WebVTT, stable URL, preview, post statistics, demo terms, no wallet requests");
}finally{await browser.close();}
