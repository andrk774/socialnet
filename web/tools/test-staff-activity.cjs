// Exercise the real admin card and settings components with artificial data only.
const assert=require("node:assert/strict");
const path=require("node:path");
const fs=require("node:fs");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../static");
const html=`<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/static/entry.css"></head><body><main></main><script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {setMe} from "/static/app/session.js";
import {AdminPage} from "/static/app/admin.js";
import {ActivitySharing} from "/static/app/staffactivity.js";
const main=document.querySelector("main");
window.show=(id,allowed=true)=>{
  history.replaceState(null,"","/admin?tab=users&user="+id);
  setMe({id:1,username:"demo",role:"admin",permissions:allowed?["users.read",...["logins","search","music","videos"].map(k=>"private."+k+".read")]:["users.read"]});
  render(h(AdminPage,{}),main)
};
window.settings=()=>{
  render(null,main); setMe({id:2,role:"user",permissions:[]});
  render(h(ActivitySharing,{}),main);
};
show(2,false)
</script></body></html>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium"});
 try{
  for(const width of [360,1280]){
   const page=await browser.newPage({viewport:{width,height:880},colorScheme:width<400?"dark":"light"});
   const errors=[],requests=[],grants={videos:null,music:null};
   page.on("pageerror",e=>errors.push(e.message));
   page.on("dialog",d=>d.accept());
   page.setDefaultTimeout(6000);
   let count=0,expire=false,revoked=false;
   const now=()=>new Date().toISOString();
   const later=()=>new Date(Date.now()+(expire?1000:1800000)).toISOString();
   await page.route("**/*",async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname,method=req.method();
    if(url.origin!=="https://demo.test")return route.abort();
    if(p==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:html});
    if(p.startsWith("/static/")){
     const file=path.resolve(root,p.slice(8));
     if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
     return route.fulfill({status:404});
    }
    const send=json=>route.fulfill({json});
    if(p.includes("/admin/users/"))return send({
     id:Number(p.split("/").pop()),username:"example",first_name:"Демо",last_name:"Проверка",role:"user",
     created_at:now(),recent_security_events:[],subscription:{active:false,expires_at:null},balance:0,debt:0
    });
    if(p.endsWith("/users/me/support-sharing")){
     if(method==="PUT"){const {scope,enabled}=req.postDataJSON();grants[scope]=enabled?later():null}
     return send(grants);
    }
    if(p.includes("/staff/private/reviews")){
     requests.push({p,method});
     if(p.includes("/access/"))return route.fulfill({status:revoked?403:204});
     if(method==="POST"){const body=req.postDataJSON();return send({...body,id:"review-"+(++count),expires_at:later()})}
     if(method==="DELETE")return route.fulfill({status:204});
     if(p.endsWith("/logins"))return send({geo_available:true,items:[{type:"login_mobile",at:now(),agent:"Android Chrome/123",ip:"2001:db8::77",place:"Тестовый город"}]});
     if(p.endsWith("/search"))return send({items:[{query:"Зелёный парк",created_at:now()},{query:"Книги",created_at:now()}]});
     if(p.endsWith("/music"))return send({items:[{artist:"Исполнитель",title:"Дорога",day:"2026-12-01"}],playing:{title:"Лес",artist:"Демо",saved_at:now()}});
     if(p.endsWith("/videos"))return send({items:[{at:now(),title:"Горы",duration:190,position:92}]});
    }
    return send({items:[]});
   });
   await page.goto("https://demo.test/");
   await page.locator(".admin-card").waitFor();
   const panel=page.locator(".sn-activity");
   assert.equal(await panel.count(),0);
   await page.evaluate(()=>window.show(2,true));
   await panel.waitFor();
   assert.equal(requests.length,0);
   const button=name=>panel.getByRole("button",{name,exact:true});
   async function open(name){
    await button(name).click();
    assert(await button("Открыть записи").isDisabled());
    await panel.locator("textarea").fill("Проверка обращения 200");
    await button("Открыть записи").click();
    await panel.locator("ol").waitFor();
   }
   await open("Входы и IP");
   await panel.getByText("2001:db8::77").waitFor();
   assert((await panel.textContent()).includes("Тестовый город"));
   assert(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
   if(process.env.ACTIVITY_SCREEN_DIR)await panel.screenshot({path:path.join(process.env.ACTIVITY_SCREEN_DIR,"card-"+width+".png")});
   await open("Поиск");
   assert.equal(await panel.getByText("2001:db8::77").count(),0);
   await panel.getByRole("searchbox").fill("парк");
   assert.equal(await panel.locator("li").count(),1);
   await button("Закрыть просмотр").click();
   assert.equal(await panel.getByText("Зелёный парк").count(),0);
   await open("Видео");
   await panel.getByText("Позиция 1:32 из 3:10").waitFor();
   await open("Музыка");
   await panel.getByText("Демо — Лес").waitFor();
   await page.evaluate(()=>window.show(3));
   await page.waitForFunction(()=>!document.body.textContent.includes("Демо — Лес"));
   await panel.waitFor();
   expire=true;
   await open("Поиск");
   await panel.locator("ol").waitFor({state:"detached"});
   assert.equal(await panel.getByText("Книги").count(),0);
   expire=false;
   if(width===360){
     await open("Видео");
     revoked=true;
     await panel.locator("ol").waitFor({state:"detached",timeout:20500});
     assert(!(await panel.textContent()).includes("Горы"));
     assert(requests.some(x=>x.p.endsWith("/access/videos")));
   }
   await page.evaluate(()=>window.settings());
   await button("Разрешить на 30 минут").first().click();
   await button("Отозвать доступ").waitFor();
   assert(grants.videos&&!grants.music);
   await button("Отозвать доступ").click();
   await button("Отозвать доступ").waitFor({state:"detached"});
   assert.equal(grants.videos,null);
   assert.equal(requests.filter(x=>x.method==="GET"&&!x.p.includes("/access/")).length,width===360?6:5);
   assert(requests.filter(x=>x.method==="DELETE").length>=5);
   assert.deepEqual(errors,[]);
   console.log("PASS user card, four sections, opt-in, close, account switch, timeout",width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
