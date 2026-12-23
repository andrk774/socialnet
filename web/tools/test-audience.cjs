// Synthetic data only. Render the compiled admin route with real production CSS.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"../static");
const styles=fs.readFileSync(path.join(root,"index.html"),"utf8").match(/<link[^>]*rel="stylesheet"[^>]*>/g).join("");
const sample=days=>({
 completeness:58.4,participating:165,hours:[{weekday:1,hour:0,sessions:6},{weekday:3,hour:12,sessions:28}],weeks:[{monday:"2026-06-01",active:60,joined:9,departed:1}],comparison:[{active:110,joined:40,departed:4},{active:87,joined:30,departed:2}],
 mix:[{band:"18–24",gender:"Мужской",size:53}],places:[{country:"Россия",city:"Омск",amount:8}],
 total:275,age_count:216,mean_age:32.2,week:130,month:244,reporters:112,mean_minutes:17.3,
 series:Array.from({length:days},(_,i)=>({d:new Date(Date.UTC(2026,5,1+i)).toISOString().slice(0,10),active:i%7*4+18,joined:i%6})),
 retention:[{n:1,returned:21,cohort:30},{n:7,returned:13,cohort:27},{n:30,returned:0,cohort:0}],
 groups:[["age","18–24",100],["age","25–34",116],["age","Не указано",59],["gender","Женский",132],["gender","Мужской",118],["country","Россия",100],["city","=1+2<&",3],["region","Ханты-Мансийский автономный округ",21],["sections","music",340],["version","0.2.14",112]].map(([kind,label,count])=>({kind,label,count}))
});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{
 const page=await browser.newPage();page.setDefaultTimeout(7000);
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",async route=>{
  const u=new URL(route.request().url()),p=u.pathname;
  if(u.hostname!=="audience.test")return route.abort();
  if(p==="/admin")return route.fulfill({contentType:"text/html",body:'<!doctype html><meta charset="utf-8">'+styles+'<main id="mount" style="max-width:1100px;margin:20px auto;padding:0 10px;box-sizing:border-box"></main>'});
  if(p==="/api/v1/admin/audience")return route.fulfill({json:sample(Number(u.searchParams.get("days")))});
  if(p==="/api/v1/admin/users/8/audience")return route.fulfill({json:{account_days:709,gender:"Мужской",age:26,city:"Омск",devices:[{model:"Android",os:"Android 15",version:"0.2.14",last:"2026-05-03"}],activity:sample(30).series.map(r=>({d:r.d,hours:4})),actions:null}});
  if(!p.startsWith("/static/"))return route.fulfill({json:{}});
  const file=path.resolve(root,p.slice(8));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
  return route.fulfill({path:file});
 });
 await page.goto("https://audience.test/admin?tab=audience");
 await page.evaluate(async()=>{
  const {h,render}=await import("/static/vendor/preact/index.js");
  const {setMe}=await import("/static/app/session.js");
  setMe({id:1,role:"admin",permissions:["analytics.read","users.read"]});
  const {AdminPage}=await import("/static/app/admin.js");
  render(h(AdminPage,{}),document.querySelector("#mount"));
 });
 await page.getByText("Средний возраст",{exact:false}).first().waitFor();
 assert.deepEqual(await page.evaluate(async()=>{
  const {reportUnit}=await import("/static/app/audience-insights.js");
  return [0,1,2,5,11,21,24,111].map(n=>reportUnit(n,"sessions"));
 }),["сеансов","сеанс","сеанса","сеансов","сеансов","сеанс","сеанса","сеансов"]);
 const series=page.locator(".au-chart button");
 for(const days of [7,90,30]){
   await page.getByLabel("Период отчёта").selectOption(String(days));
   await page.waitForFunction(n=>document.querySelectorAll(".au-chart button").length===n,days);
 }
 await page.getByText("Показать регистрации").click();
 assert.equal(await series.count(),30);
 for(const mode of ["light","dark"]){
  await page.evaluate(mode=>document.querySelector("mango-projects").dataset.mode=mode,mode);
  for(const width of [320,390,768,1440]){
   await page.setViewportSize({width,height:900});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,"overflow at "+width);
   if(process.env.QA_OUTPUT&&[390,1440].includes(width))await page.screenshot({path:path.join(process.env.QA_OUTPUT,"report-"+width+"-"+mode+".png"),fullPage:true});
  }
 }
 await page.getByRole("button",{name:"Города",exact:true}).click();
 await page.getByLabel("Место на карте").waitFor();
 assert.match(await page.getByLabel("Место на карте").innerText(),/Омск/);
 await page.getByRole("button",{name:"Ближе"}).click();
 await page.getByRole("button",{name:"Весь мир"}).click();
 await page.locator(".ai-weeks summary").click();
 assert.match(await page.locator(".ai-weeks").innerText(),/2026-06-01/);
 const download=page.waitForEvent("download");await page.getByText("Excel XML").click();
 const xml=fs.readFileSync(await (await download).path(),"utf8");
 assert.ok(xml.includes("=1+2&lt;&amp;")&&!xml.includes("ss:Formula"));
 assert.equal(await page.evaluate(xml=>new DOMParser().parseFromString(xml,"application/xml").getElementsByTagName("Worksheet").length,xml),7);
 await page.emulateMedia({media:"print"});
 const pdf=await page.pdf({format:"A4",printBackground:true});
 assert.ok(pdf.length>5000);
 await page.emulateMedia({media:"screen"});
 await page.evaluate(async()=>{
  const {h,render}=await import("/static/vendor/preact/index.js");const {UserAudience}=await import("/static/app/audience.js");
  render(h(UserAudience,{id:8}),document.querySelector("#mount"));
 });
 await page.getByText("Омск").waitFor();assert.equal(await page.locator("details").count(),0);
 assert.deepEqual(errors,[]);console.log("OK: 8 viewports, periods, report XML, print PDF, limited profile");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
