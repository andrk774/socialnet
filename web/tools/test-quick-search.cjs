const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../static");
const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="/static/styles.css" rel="stylesheet"><header class="topbar"><div class="topbar-in"></div></header>
<main style="height:100vh"></main><script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {setMe} from "/static/app/session.js";
import {QuickSearch} from "/static/app/quicksearch.js";
window.mount=(enabled)=>{
 const user={id:1,username:"me",search_history_enabled:enabled};
 setMe(user);
 render([h('a',{class:'wordmark'},h('span',{class:'brand-mark'},'S'),'SocialNet'),
 h(QuickSearch,{key:String(enabled),user,path:'/'}),h('span',{class:'avatar'},'Т')],document.querySelector('.topbar-in'));
};
window.mount(true);</script>`;
const person={id:2,first_name:"Алина",last_name:"Соколова",username:"alina",mutual_count:2};
const group={id:3,name:"Енотиха Арт",slug:"art",members_count:636,description:"Творчество и дизайн. ".repeat(5),my_role:""};
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  for(const width of [320,768,1250]){
   const page=await browser.newPage({viewport:{width,height:805},colorScheme:width===768?"dark":"light"});
   const errors=[],requests=[];
   page.setDefaultTimeout(5000);
   page.on("pageerror",err=>{errors.push(err.message);console.error(err.message)});
   let cancel=true, history=["Озеро","Музыка","Путешествия", "Тургояк","Книги","Озеро"];
   page.on("dialog",d=>cancel?d.dismiss():d.accept());
   await page.route("**/*",async route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    if(u.origin!=="https://fixture.test")return route.abort();
    if(p==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:html});
    if(p.startsWith("/static/")){
     const file=path.resolve(root,p.slice(8));
     if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
     return route.fulfill({status:404});
    }
    const method=req.method();
    requests.push([method,p,req.postDataJSON(),u.searchParams.get('q')]);
    if(p.endsWith("/friends/suggestions"))return route.fulfill({json:{items:[person]}});
    if(p.endsWith("/communities/popular"))return route.fulfill({json:{items:[group]}});
    if(p.endsWith("/search/history")){
     if(method==="DELETE")history=[];
     return route.fulfill(method==="GET"?{json:{items:history.map(query=>({query}))}}:{status:204});
    }
    if(p.endsWith("/search")&&u.searchParams.get("type")==="quick"){
     const q=u.searchParams.get('q');
     if(q==="медленно")await new Promise(r=>setTimeout(r,750));
     return route.fulfill({json:{users:[{...person,first_name:q,last_name:"Пэм",mutual_count:0}],communities:[group]}});
    }
    if(p.endsWith("/users/2/friend"))return route.fulfill({json:{status:"request_sent"}});
    if(p.endsWith("/communities/3/join"))return route.fulfill({status:202,json:{status:"requested"}});
    return route.fulfill({status:404});
   });
   await page.goto("https://fixture.test/");
   const input=page.locator("#q"),panel=page.locator(".qs-panel");
   await input.click();
   await page.getByText("Недавние").waitFor();
   assert.equal(await page.locator(".qs-recent button").count(),5);
   const fits=()=>panel.evaluate(el=>{
    const r=el.getBoundingClientRect();
    return r.left>=0 && r.right<=innerWidth && r.bottom<=innerHeight && el.scrollWidth<=el.clientWidth;
   });
   assert(await fits());
   if(process.env.QS_SHOTS)await panel.screenshot({path:process.env.QS_SHOTS+"/recent-"+width+".png"});
   await page.getByText("Очистить",{exact:true}).click();
   assert(!requests.some(r=>r[0]==="DELETE"));
   cancel=false;
   await page.getByText("Очистить",{exact:true}).click();
   await page.getByText("История очищена").waitFor();
   assert.equal(requests.filter(r=>r[0]==="DELETE").length,1);
   await input.fill("е");
   await page.getByText("Введите ещё один символ").waitFor();
   const slow=page.waitForRequest(r=>new URL(r.url()).searchParams.get("q")==="медленно");
   await input.fill("медленно");await slow;
   await input.fill("Енотиха");
   await page.getByText("Енотиха Пэм").waitFor();
   await page.waitForTimeout(600);
   assert(await page.getByText("Енотиха Пэм").isVisible());
   assert(!requests.some(r=>r[0]==="POST"||r[3]==="е"));
   assert(await fits());
   if(process.env.QS_SHOTS)await panel.screenshot({path:process.env.QS_SHOTS+"/typed-"+width+".png"});
   await page.getByRole("button",{name:/Добавить в друзья/}).click();
   await page.getByRole("button",{name:/Заявка отправлена · Енотиха Пэм/}).waitFor();
   await page.getByRole("button",{name:/Вступить в сообщество/}).click();
   await page.getByRole("button",{name:/Заявка отправлена · Енотиха Арт/}).waitFor();
   await input.press("ArrowDown");
   assert(await page.locator(".qs-all:focus").count());
   await page.keyboard.press("Escape");await panel.waitFor({state:"hidden"});
   await input.click();await page.getByRole("button",{name:"Очистить запрос"}).click();
   await page.getByText("Люди").waitFor();
   assert.equal(await input.inputValue(),"");
   await input.fill("поход");await input.press("Enter");
   await page.waitForURL(u=>u.pathname==="/search"&&u.searchParams.get('q')==="поход");
   assert.deepEqual(requests.filter(r=>r[0]==="POST"&&r[1].endsWith('/history')).map(r=>r[2]),[{query:"поход"}]);
   const pos=requests.length;
   await page.evaluate(()=>window.mount(false));
   await input.click();
   await page.getByText("Люди").waitFor();
   assert.equal(await page.locator("#history-indicator").count(),0);
   await input.fill("поиск");await input.press("Enter");
   await page.waitForURL(u=>u.searchParams.get('q')==="поиск");
   assert(!requests.slice(pos).some(r=>r[1].endsWith("/history")));
   assert.deepEqual(errors,[]);
   console.log("PASS quick search",width);
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
