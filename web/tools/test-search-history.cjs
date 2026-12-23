const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../static");
const html = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<link href="/static/styles.css" rel="stylesheet"><main></main><script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {setMe} from "/static/app/session.js";
import {AdminPage} from "/static/app/admin.js";
import {SearchHistorySettings, rememberSearch} from "/static/app/searchhistory.js";
const main=document.querySelector("main");
window.admin=(id,allowed=true)=>{
  setMe({id:1,role:"admin",permissions:allowed?["users.read","private.search.read"]:["users.read"]});
  history.replaceState(null,"","/admin?tab=users"+(id?"&user="+id:""));
  render(h(AdminPage,{}),main);
};
window.owner=()=>{
  setMe({id:2,role:"user",search_history_enabled:false});
  render(h(SearchHistorySettings,{}),main);
};
window.submitSearch=rememberSearch;
window.owner();</script>`;

(async()=>{
 const b=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try {
  for(const width of [320,1024]) {
   const page=await b.newPage({viewport:{width,height:800}}), errors=[], requests=[];
   page.setDefaultTimeout(5500);
   page.on("pageerror",e=>errors.push(e.message));
   page.on("dialog",d=>d.accept());
   await page.route("**/*",route=>{
    const req=route.request(),u=new URL(req.url()),p=u.pathname;
    if(u.origin!=="https://fixture.test")return route.abort();
    if(p==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:html});
    if(p.startsWith("/static/")){
     const file=path.resolve(root,p.slice(8));
     if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
     return route.fulfill({status:404});
    }
    requests.push([req.method(),p,req.postDataJSON()]);
    if(/\/admin\/users\/\d+$/.test(p))return route.fulfill({json:{
      id:Number(p.split("/").pop()),username:"demo",first_name:"Тест",last_name:"Пользователь",
      email:"demo@example.test",role:"user",created_at:"2026-10-04T09:15:00Z",balance:0,debt:0,
      recent_security_events:[],subscription:{active:false,auto_renew:false,expires_at:null}
    }});
    if(p.endsWith("/staff/search/statistics")){assert.equal(u.search,"");return route.fulfill({json:width===320?{suppressed:true,accounts_min:0,searches_min:0}:{suppressed:false,accounts_min:15,searches_min:35}});}
    if(p.endsWith("/reviews"))return route.fulfill({json:{id:"demo",subject_id:2,expires_at:new Date(Date.now()+60000).toISOString()}});
    if(p.endsWith("/search"))return route.fulfill({json:{items:[{query:"Горные маршруты",created_at:new Date().toISOString()}]}});
    return route.fulfill(req.method()==="GET"?{json:{items:[]}}:{status:204});
   });
   await page.goto("https://fixture.test/");
   await page.locator("summary").click();
   await page.evaluate(()=>window.submitSearch("скрыто"));
   await page.getByText("Включить историю",{exact:true}).click();
   await page.getByText("Отключить и удалить историю").waitFor();
   await page.evaluate(()=>window.submitSearch("  поход "));
   await page.getByText("Отключить и удалить историю").click();
   await page.getByText("Включить историю",{exact:true}).waitFor();
   assert.deepEqual(requests.filter(([m])=>m==="POST").map(r=>r[2]),[{query:"поход"}]);
   await page.evaluate(()=>window.admin(2,false));
   await page.locator(".admin-card").waitFor();
   assert.equal(await page.locator("textarea").count(),0);
   await page.evaluate(()=>window.admin(2));
   await page.locator(".admin-card").waitFor();
   assert.equal(await page.getByText("Показать историю").count(),0);
   assert.equal(await page.locator("#search-totals").count(),0);
   await page.evaluate(()=>window.admin(3));
   await page.locator(".admin-card").waitFor();
   assert.equal(await page.getByText("Горные маршруты").count(),0);
   await page.evaluate(()=>window.admin(null));
   await page.locator("#search-totals").waitFor();
   if(width===320)await page.getByText(/Недостаточно аккаунтов для обезличенной/).waitFor();
   else await page.getByText("35+",{exact:true}).waitFor();
   assert.equal(requests.filter(r=>r[1].endsWith("/staff/search/statistics")).length,1);
   assert(!requests.some(r=>r[1].includes("/reviews")));
   assert.deepEqual(errors,[]);
   console.log("PASS search history fixture",width);
   await page.close();
  }
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
