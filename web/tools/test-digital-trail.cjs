const assert=require("node:assert/strict"),path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(process.env.STATIC_ROOT||path.join(__dirname,"../static"));
const shell='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><div id="app"></div><script type="module" src="/static/app/bundle.js"></script></html>';
const base="https://social.test";
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:850},colorScheme:width<500?"dark":"light",serviceWorkers:"block"});
 let owner=1, writes=[],errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 page.setDefaultTimeout(5000);
 const events=[];
 let staff=false, cluster=false;
 page.on("dialog",d=>d.accept());
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",r=>{
   const {origin,pathname:p}=new URL(r.request().url());
   if(origin!==base)return r.abort();
   if(p==="/settings"||p==="/admin")return r.fulfill({contentType:"text/html",body:shell});
   if(p==="/static/entry.css"||p==="/static/app/bundle.js")return r.fulfill({path:root+p.slice(7)});
   if(r.request().method()!=="GET"&&p!=="/api/v1/auth/refresh")writes.push(p);
   events.push(p);
   const data={
     "/api/v1/admin/users":{items:Array.from({length:9},(_,i)=>({
       id:i+10,username:"fixture"+i,first_name:"Тест",last_name:"",role:"user",email_verified:i===8,is_bot:false,
       created_at:new Date(Date.now()-(cluster?10000:60000)*i).toISOString()
     }))},
     "/api/v1/auth/refresh":{access_token:"fake"},
     "/api/v1/users/me":{id:owner,permissions:staff?["users.read"]:[],username:"demo",email_verified:true,first_name:"Тест",last_name:""}
   };
   return r.fulfill({json:data[p]||{items:[],unread:0}});
 });
 const go=()=>page.goto(base+"/settings?tab=footprint");
 const click=name=>page.locator(".sn-trail").getByRole("button",{name,exact:true}).click();
 const fit=async()=>{
   const overflow=await page.locator(".sn-trail").evaluate(el=>[el,...el.querySelectorAll("sn-activity, sn-personal, sn-trail-downloads, .sn-ac, .pc-panel")].filter(x=>x.scrollWidth>x.clientWidth+2 || x.getBoundingClientRect().right>innerWidth+2).map(x=>x.tagName));
   assert.deepEqual(overflow,[]);
 };
 try{
   await go();
   await page.locator("sn-activity button").first().waitFor();
   if(process.env.TRAIL_SCREEN)await page.screenshot({path:process.env.TRAIL_SCREEN+"-initial-"+width+".png"});
   await click("Показать данные");
   await fit();
   assert.equal(events.some(p=>p.endsWith("/search/history")),false);
   await click("Включить историю");
   await click("Включить персонализацию");
   await click("Кино");
   const first=page.locator(".pc-card").first();
   await first.locator("summary").click();
   await first.locator("details li").first().waitFor({state:"visible"});
   await fit();
   const down=page.waitForEvent("download");
   await click("ZIP");
   const file=await down;
   assert.equal(file.suggestedFilename(),"socialnet-footprint.zip");
   require("node:child_process").execFileSync("python3",["-c",`
import sys,json,zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
 assert archive.testzip() is None and 'history.csv' in archive.namelist()
 data=json.loads(archive.read('history.json'))
 assert data['activity']['enabled'] and data['personal']['enabled']
`,await file.path()]);
   if(process.env.TRAIL_SCREEN)await page.screenshot({path:process.env.TRAIL_SCREEN+"-"+width+".png"});
   owner=2;await go();
   await click("Показать данные");
   await page.getByRole("button",{name:"Включить историю",exact:true}).waitFor();
   assert.equal(await page.locator(".pc-card").count(),0);
   owner=1;await go();
   await click("Показать данные");
   await click("Отключить и очистить");
   await page.getByRole("button",{name:"Включить историю",exact:true}).waitFor();
   assert.equal(await page.locator(".pc-card").count(),0);
   if(width===1280){
     staff=true;
     const admin=()=>page.goto(base+"/admin?tab=users");
     await admin();
     await page.locator(".admin-users").waitFor();
     assert.equal(await page.locator(".sn-trail-signal").count(),0);
     cluster=true;await admin();
     await page.locator(".sn-trail-signal").waitFor();
     assert.match(await page.locator(".sn-trail-signal").innerText(),/— 8\./);
     staff=false;events.length=0;await admin();
     await page.getByText("Нет доступа",{exact:true}).waitFor();
     assert.equal(events.includes("/api/v1/admin/users"),false);
   }
   assert.deepEqual(errors,[]);
   assert.equal(writes.some(p=>p.includes("preferences")),false);
   console.log("PASS SocialNet user controls, cinema, export, consent and account isolation",width);
 }catch(e){console.log(errors,await page.locator(".sn-trail").innerText({timeout:750}).catch(()=>"no panel").then(s=>s.slice(0,370)));throw e}
 finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{for(const w of [320,390,1280])await run(browser,w)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
