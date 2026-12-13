const {chromium}=require("playwright"), assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  for(const lang of ["ru","en"]){
   const p=await browser.newPage({viewport:{width:390,height:840}});
   p.setDefaultTimeout(4000);
   const requests=[],errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   await p.route("https://setup.test/**",async r=>{
    const req=r.request(),url=new URL(req.url()).pathname;
    if(url==="/")return r.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><div id="app"></div><div id="config-site" tabindex="-1"></div>'});
    if(url.endsWith(".js"))return r.fulfill({path:path.join(__dirname,"../static",url),contentType:"text/javascript"});
    requests.push([req.method(),url]);
    const responses={
     site:{public_url:"https://example.org",cookie_secure:true},turn:{enabled:false},
     ai:{rag_local:true},providers:{providers:[{id:"mango"}]}
    };
    const data=responses[url.split("/").pop()];
    return r.fulfill({status:data?200:403,json:data||{message:"forbidden"}});
   });
   await p.goto("https://setup.test/");
   await p.evaluate(async lang=>{
    localStorage.setItem("sn-locale",lang);
    const {h,render}=await import("/vendor/preact/index.js");
    const {Setup}=await import("/app/setup.js");
    render(h(Setup,{}),document.getElementById("app"));
   },lang);
   const root=p.locator("#quick-setup");
   const start=root.locator("button").first(),next=root.locator("button").last();
   await start.click();
   await root.getByText(/HTTPS/).waitFor();
   await root.locator("button").nth(1).click();
   assert.equal(await p.evaluate(()=>document.activeElement.id),"config-site");
   for(let i=0;i<4;i++)await next.click();
   await root.getByText(/Не удалось|Could not/).waitFor();
   assert.equal(requests.length,4);
   await root.locator("select").selectOption("mango");
   await start.click();
   await root.getByText(/HTTPS/).waitFor();
   for(let i=0;i<5;i++)await next.click();
   await root.getByText(/^Mango ID есть|^Mango ID is listed/).waitFor();
   assert.equal(requests.length,9);
   assert(requests.every(([method])=>method==="GET"));
   assert.deepEqual(errors,[]);
   console.log(lang,"OK");
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
