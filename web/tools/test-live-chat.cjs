// Synthetic chat, documents and wallet only. The engine is isolated to exercise
// SocialNet's own draft, account, media-access and payment boundaries.
const assert=require("node:assert/strict"), path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(process.env.STATIC_ROOT||path.join(__dirname,"../static"));
const base="https://fixture.test", doc="700afbd2-608f-4987-9f04-5424c5ae5907";
const url="/api/v1/documents/"+doc+"/download";
const gif=Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==","base64");
const shell='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><div id="app"></div><script type="module" src="/static/app/bundle.js"></script></html>';
async function run(browser,width){
 const page=await browser.newPage({viewport:{width,height:810},colorScheme:width<600?"dark":"light",serviceWorkers:"block"});
 page.setDefaultTimeout(6000);
 const errors=[],writes=[],loads=[];
 let encrypted=false,unavailable=false;
 const attachment={kind:"document",title:"mango-live-winter",ext:"gif",size:gif.length,id:doc,url};
 const row={conversation_id:12,id:21,created_at:new Date().toISOString(),sender_id:2,kind:"text",body:"",attachments:[attachment],encrypted:false};
 const peer={id:2,username:"friend",first_name:"Друг",last_name:""};
 page.on("pageerror",e=>errors.push(e.stack));
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",r=>{
   const req=r.request(),{origin,pathname:p}=new URL(req.url());
   if(origin!==base){errors.push("External request");return r.abort()}
   if(p==="/im/12")return r.fulfill({contentType:"text/html",body:shell});
   if(p==="/static/app/bundle.js")return r.fulfill({path:process.env.SN_BUNDLE||path.join(root,"app/bundle.js")});
   if(p==="/static/entry.css")return r.fulfill({path:process.env.SN_CSS||path.join(root,"entry.css")});
   if(/^\/static\/[a-z-]+\.css$/.test(p))return r.fulfill({path:path.join(__dirname,"../static",p.slice(8))});
   if(p===url){loads.push(req.headers().authorization);return r.fulfill({contentType:"application/octet-stream",body:gif})}
   if(p==="/media/"+doc+"/full")return r.fulfill({contentType:"image/gif",body:gif});
   const reply=json=>r.fulfill({json});
   if(req.method()==="POST"){
     if(p.endsWith("/auth/refresh"))return reply({access_token:"fixture"});
     if(p.endsWith("/documents")){
       writes.push({p,body:req.postDataBuffer().toString("latin1")});return reply({id:doc});
     }
     if(p.endsWith("/messages")){
       writes.push({p,body:req.postDataJSON()});return reply({...row,id:22,sender_id:1});
     }
     if(p.endsWith("/gifts")){
       writes.push({p,body:req.postDataJSON()});return reply({balance:50});
     }
     if(p.endsWith("/ai/generate"))return reply({id:doc,url:"/media/"+doc+"/full?acl=2"});
   }
   if(p.endsWith("/users/me"))return reply({id:1,username:"one",first_name:"Анна",last_name:"",email_verified:true});
   if(p.endsWith("/ai/status"))return reply({images:true,image_references:false});
   if(p.endsWith("/conversations"))return reply({items:[{id:12,kind:"direct",peer,last_message:row}]});
   if(p.endsWith("/important"))return reply({message_ids:[]});
   if(p.endsWith("/draft")&&unavailable)return r.fulfill({status:503,json:{}});
   if(p.endsWith("/draft"))return reply({user_id:1,encrypted,enabled:false,body:"",revision:1});
   if(p.endsWith("/gifts/catalog"))return reply({items:[{id:1,name:"Сердце",price:10}]});
   if(p.endsWith("/messages"))return reply({items:[{...row,encrypted},{...row,id:20,attachments:[{...attachment,title:"обычный"}]}]});
   return reply({items:[],next_cursor:null,unread:0});
 });
 const click=(name,within=page)=>within.getByRole("button",{name,exact:true}).first().click();
 const gifts=async()=>{await click("Прикрепить");await page.locator(".chat-attachment-option").filter({hasText:"Подарок"}).click()};
 const go=async()=>{
   await page.goto(base+"/im/12");
   await page.locator("#message-21").waitFor({state:"attached"});
   await page.evaluate(bytes=>{
     const file=()=>new File([new Uint8Array(bytes)],"mango-live-winter.gif",{type:"image/gif"});
     window.MangoLive={
       owner(){},mount(el,opts){
         const b=document.createElement("button");b.type="button";b.textContent=opts.gifts?"Открытка тест":"Стикер тест";
         window.savedCallback=()=>opts.onFile(file());b.onclick=window.savedCallback;
         el.append(b);return ()=>el.replaceChildren();
       },
       async fromImage(blob){if(blob.type!=="image/gif")throw Error();return file()},
       play(el,load){
         load().then(blob=>el.dataset.loaded=blob.type);
         return ()=>el.replaceChildren();
       },
       gift(el,name){el.dataset.gift=name;return ()=>el.replaceChildren()}
     };
   },[...gif]);
 };
 try{
   await go();
   await click("Стикеры");
   await click("Стикер тест");
   await page.locator(".chat-file-draft [data-loaded]").waitFor({state:"attached"});
   await page.locator(".chat-file-info small").filter({hasText:"Готово"}).waitFor();
   assert.equal(writes.length,1);
   assert.equal(writes[0].p,"/api/v1/documents");
   assert.match(writes[0].body,/filename="mango-live-winter\.gif"/);
   await page.evaluate(()=>window.savedCallback());
   await click("Отправить",page.locator(".chat-form"));
   await page.locator('#message-22 [data-loaded="image/gif"]').waitFor({state:"attached"});
   assert.deepEqual(writes[1].body.attachments,[{kind:"document",id:doc}]);
   assert.equal(await page.locator("#message-20 .doc-list").count(),1);
   assert(loads.length>0&&loads.every(x=>x==="Bearer fixture"));
   await click("Стикеры");
   await click("По описанию");
   await page.locator(".graffiti-description textarea").fill("Дружелюбный кот");
   await click("Создать с ИИ");
   await click("Оживить и прикрепить");
   await page.locator(".chat-file-draft .icon-btn").click();
   await gifts();
   await click("Бесплатные открытки для чата");
   await click("Открытка тест");
   await page.locator(".chat-file-draft .icon-btn").click();
   assert.equal(writes.length,4);
   assert(!writes.some(x=>x.p.endsWith("/gifts")));
   await gifts();
   await page.locator('.creator-gifts button [data-gift="Сердце"]').locator("..").click();
   assert.equal(writes.length,4);
   await page.locator(".creator-gifts button.primary").click();
   await page.locator('.creator-gifts [role="status"] [data-gift="Сердце"]').waitFor({state:"attached"});
   assert.equal(writes.length,5);
   assert.equal(writes[4].body.gift_id,1);
   assert(writes[4].body.idempotency_key);
   unavailable=true;
   await go();
   await click("Стикеры");
   await page.locator(".custom-stickers").waitFor();
   assert.equal(await page.locator(".sn-live-studio").count(),0);
   unavailable=false;
   encrypted=true;
   await go();
   await click("Стикеры");
   await page.locator(".custom-stickers").waitFor();
   assert.equal(await page.locator(".sn-live-studio").count(),0);
   assert.equal(writes.length,5);
   assert.deepEqual(errors,[]);
   console.log("PASS",width,"SocialNet animated document, draft, stale callbacks, AI, paid/free gifts and encryption guard");
 }catch(e){console.error(errors,(await page.locator("body").innerText()).slice(-420));throw e}
 finally{await page.close()}
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{for(const width of [360,1100])await run(browser,width)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
