const {chromium}=require("playwright");
const assert=require("node:assert/strict"), path=require("node:path");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  for(const width of [360,1280]){
   const p=await browser.newPage({viewport:{width,height:860}});
   p.setDefaultTimeout(4500);
   const errors=[];
   p.on("pageerror",e=>errors.push(e.message));
   p.on("dialog",d=>d.accept());
   let state={revision:0,design:{name:"socialnet",mark:"S",tagline:"",palette:"blue",home:[],disabled:[]}};
   await p.route("https://studio.test/**",async r=>{
    const req=r.request(),url=new URL(req.url()).pathname;
    if(url==="/")return r.fulfill({contentType:"text/html",body:'<meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/network.css"><main id="app" style="max-width:940px;margin:16px auto"></main>'});
    if(url.endsWith(".js")||url.endsWith(".css"))return r.fulfill({path:path.join(__dirname,"../static",url)});
    if(url!=="/api/v1/admin/network-design")return r.fulfill({status:404});
    if(req.method()==="PUT"){
     const body=req.postDataJSON();assert.equal(body.revision,state.revision);
     state={revision:state.revision+1,design:body.revert?state.previous:body.design,previous:state.design};
    }
    return r.fulfill({json:state});
   });
   await p.goto("https://studio.test/");
   await p.evaluate(async ()=>{
    const {h,render}=await import("/vendor/preact/index.js");
    const {NetworkEditor}=await import("/app/network-editor.js");
    render(h(NetworkEditor,{}),document.getElementById("app"));
   });
   const button=name=>p.getByRole("button",{name,exact:true});
   await button("Клуб").click();
   await p.getByLabel("Название сети").fill("Вместе");
   await p.getByLabel("Знак",{exact:true}).fill("В");
   await p.getByLabel("Приветствие").fill("Встречаемся на маршруте");
   await p.getByLabel("Игровая платформа",{exact:true}).uncheck();
   await button("Походы выше").click();
   await button("Опубликовать").click();
   await p.getByText("Изменения опубликованы.").waitFor();
   assert.equal(state.design.name,"Вместе");
   assert.equal(state.design.home[0],"hikes");
   assert.deepEqual(state.design.disabled,["games"]);
   assert.equal(await p.evaluate(()=>document.documentElement.dataset.network),"forest");
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"overflow "+width);
   if(process.env.SHOTS)await p.screenshot({path:path.join(process.env.SHOTS,"editor-"+width+".png"),fullPage:true});
   await button("Вернуть предыдущую версию").click();
   await p.getByText("Предыдущая версия восстановлена.").waitFor();
   assert.equal(state.design.name,"socialnet");
   await p.locator("summary").click();
   await p.locator('input[type=file]').setInputFiles({name:"bad.json",mimeType:"application/json",buffer:Buffer.from('{"home":["//other"]}')});
   await p.getByText(/Проверьте формат/).waitFor();
   assert.equal(state.revision,2);
   assert.deepEqual(errors,[]);
   console.log("network editor OK",width);
   await p.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
