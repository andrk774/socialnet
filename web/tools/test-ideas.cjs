// Run the shipped UI on an isolated origin. All responses and pictures are synthetic.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,"../static"),origin="https://fixture.test";
const shell='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><div id="app"></div><script type="module" src="/static/app/bundle.js"></script></html>';
const user={id:51,username:"owner",first_name:"Автор",last_name:"",email_verified:true,privacy:{profile_visibility:"everyone",friends_visibility:"friends",online_visibility:"friends",message_privacy:"friends",searchable:true}};
const topics=["Искусство","Дизайн","Фотография","Стиль","Интерьер","Путешествия","Природа","Еда","Спорт","Технологии","Музыка","Своими руками"].map((title,i)=>({id:"art design photo style home travel nature food sport tech music diy".split(" ")[i],title}));
const names=["На рассвете у озера","Утренние горы","Вид с перевала","Акварель в дороге","Тихая бухта","Весна в долине","За горизонт","Шум моря","Открытая мастерская"];
function post(id){
  const src="/pic/"+id;
  return {id,author:{id:7,username:"anya",first_name:"Аня",last_name:"Волкова"},text:names[id-1],
    audience:"everyone",photos:id===3?[]:[{url:src,thumb_url:src}],videos:id===3?[{poster_url:src,title:"Пейзаж"}]:[]};
}
function picture(id){
  const a=["#ffc48c","#afccd5","#f3896e","#92caba","#9cbfe7","#fadc99"][id%6];
  const b=["#7d413e","#184f57","#852746","#165445","#142954","#826052"][id%6];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="'+a+'"/><circle cx="'+(118+id*19)+'" cy="140" r="60" fill="#fff2ce"/><path fill="'+b+'" opacity=".52" d="M0 320L'+(130+id*23)+' 170L400 300V400H0Z"/><path fill="'+b+'" d="M0 300Q180 '+(140+id*27)+' 400 215V400H0Z"/></svg>';
}
async function check(browser,width){
 const page=await browser.newPage({viewport:{width,height:886},colorScheme:width===390?"dark":"light",serviceWorkers:"block"});
 page.setDefaultTimeout(6000);
 const errors=[],requests=[],saved=new Set(),changes=[];
 let fail=true,revoked=false,released,held;
 const waiting=new Promise(resolve=>held=resolve),release=new Promise(resolve=>released=resolve);
 page.on("pageerror",e=>errors.push(e.message));
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",async route=>{
   const req=route.request(),url=new URL(req.url()),p=url.pathname;
   if(url.origin!==origin)return route.abort();
   if(req.resourceType()==="document")return route.fulfill({body:shell,contentType:"text/html"});
   if(p.startsWith("/pic/"))return route.fulfill({body:picture(Number(p.slice(5))),contentType:"image/svg+xml"});
   if(p.startsWith("/static/")){
     const f=p==="/static/app/bundle.js"&&process.env.SN_BUNDLE||p==="/static/entry.css"&&process.env.SN_CSS||path.resolve(root,p.slice(8));
     if((f.startsWith(root+path.sep)||f===process.env.SN_BUNDLE||f===process.env.SN_CSS)&&fs.existsSync(f))return route.fulfill({path:f});
     return route.fulfill({status:404});
   }
   const ok=json=>route.fulfill({json}),error=status=>route.fulfill({status,json:{error:{code:"fixture",message:"Недоступно"}}});
   if(p.endsWith("/auth/refresh"))return ok({access_token:"fixture"});
   if(p.endsWith("/users/me"))return ok(user);
   if(p.endsWith("/feed/ideas/saved"))return ok({collection_id:saved.size?9:0,post_ids:[...saved]});
   if(p.includes("/feed/ideas/saved/")){
     const id=Number(p.split("/").pop());
     changes.push([req.method(),id]);
     if(id===2)return error(404);
     if(id===3)return error(422);
     if(req.method()==="PUT")saved.add(id);else saved.delete(id);
     return ok({collection_id:9,saved:saved.has(id)});
   }
   if(p.endsWith("/feed/ideas")){
     const params=Object.fromEntries(url.searchParams);
     requests.push(params);
     if(params.before&&fail){fail=false;return error(503);}
     if(params.q==="ожидание"){held();await release;return ok({items:[post(9)],topics});}
     if(params.q)return ok({items:params.q==="море"?[post(8)]:[],topics});
     if(params.before)return ok({items:[post(7),post(8)],topics});
     const items=[1,2,3,4,5,6,7].filter(id=>!revoked||id>2).map(post);
     return ok({items:[...items,{...post(9),audience:"friends"},{...post(10),photos:[]}],topics,next_cursor:"cursor-a"});
   }
   return ok({items:[],next_cursor:null,unread:0});
 });
 const cards=page.locator(".idea-card"),pin=n=>page.locator('.idea-inner:has(a[href="/p/'+n+'"]) button');
 const waitCount=n=>page.waitForFunction(count=>document.querySelectorAll(".idea-card").length===count,n);
 const btn=name=>page.locator(".ideas-page").getByRole("button",{name,exact:true});
 try{
   if(width===340){
     await page.goto(origin+"/ideas");
   }else{
     await page.goto(origin+"/services");
     if(width<600){
       await page.locator(".tabbar button[aria-haspopup=dialog]").click();
       await page.locator("#sn-more input[type=search]").fill("Идеи");
       await page.locator('#sn-more a[href="/ideas"]').click();
     }else{
       await page.locator('nav a[href="/ideas"]:visible').first().click();
     }
     await page.waitForURL(origin+"/ideas");
   }
   await waitCount(7);
   await page.waitForFunction(()=>Array.from(document.querySelectorAll(".idea-card")).every(c=>c.style.gridRowEnd));
   assert.equal(await page.locator(".ideas-topics button").count(),13);
   assert.equal(await page.locator(".idea-feature").count(),1);
   assert.equal(await page.locator(".idea-open").first().getAttribute("href"),"/p/1");
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert(await page.evaluate(()=>{
     const boxes=[...document.querySelectorAll(".idea-inner")].map(e=>e.getBoundingClientRect());
     return boxes.every((a,i)=>boxes.slice(i+1).every(b=>b.top>=a.bottom||b.left>=a.right||b.right<=a.left));
   }));
   if(process.env.SHOTS)await page.screenshot({path:path.join(process.env.SHOTS,"ideas-"+width+".png")});
   await btn("Ещё идеи").click();
   await btn("Повторить").click();
   await waitCount(8);
   assert.equal(requests.at(-1).before,"cursor-a");
   await btn("В тренде").click();
   await waitCount(7);
   assert.equal(requests.at(-1).mode,"trending");
   await btn("Для вас").click();
   await waitCount(7);
   await btn("Природа").click();
   await waitCount(7);
   const search=page.locator(".ideas-tools input");
   await search.fill("ожидание");await search.press("Enter");
   await Promise.race([waiting,page.waitForTimeout(3000).then(()=>{throw Error("No search request");})]);
   await search.fill("море");await search.press("Enter");
   await waitCount(1);released();
   assert.deepEqual(requests.at(-1),{mode:"personal",topic:"nature",limit:"24",q:"море"});
   await page.locator('.idea-open[href="/p/8"]').waitFor();
   await search.fill("нет совпадений");await search.press("Enter");
   await btn("Показать все темы").click();await waitCount(7);
   await pin(1).press("Enter");
   await page.locator('.ideas-saved[href="/collections/9"]').waitFor();
   assert.equal(await pin(1).getAttribute("aria-pressed"),"true");
   await pin(1).click();
   await page.locator('.ideas-notice').filter({hasText:"Убрано"}).waitFor();
   assert.deepEqual(changes,[["PUT",1],["DELETE",1]]);
   await pin(3).click();await page.locator('.ideas-notice').filter({hasText:"200"}).waitFor();
   assert.equal(await pin(3).getAttribute("aria-pressed"),"false");
   await pin(2).click();await waitCount(6);
   revoked=true;
   await page.evaluate(()=>document.dispatchEvent(new Event("visibilitychange")));
   await waitCount(5);
   assert.equal(await pin(1).count(),0);
   assert.deepEqual(errors,[]);
   console.log("Ideas OK",width,requests.length,await cards.count());
 }catch(e){
   console.error(errors.slice(0,3),requests.slice(-2),(await page.locator("body").innerText()).slice(0,750));throw e;
 }finally{released();await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{for(const width of [340,390,1280])await check(browser,width);}finally{await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
