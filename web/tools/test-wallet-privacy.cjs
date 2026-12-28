// Browser QA on an isolated origin with intercepted APIs. No real payments.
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
 const created_at=new Date().toISOString();
 await page.routeWebSocket("**/*",s=>s.close());
 await page.route("**/*",r=>{
   const {origin,pathname:p}=new URL(r.request().url());
   if(origin!==base)return r.abort();
   if(p==="/wallet")return r.fulfill({contentType:"text/html",body:shell});
   if(p==="/static/entry.css"||p==="/static/app/bundle.js")return r.fulfill({path:root+p.slice(7)});
   if(r.request().method()==="POST"&&/wallet|donate/.test(p))writes.push(p);
   const data={
    "/api/v1/auth/refresh":{access_token:"fake"},
    "/api/v1/users/me":{id:owner,username:"demo",email_verified:true,first_name:"Тест",last_name:""},
    "/api/v1/wallet":{balance:1850,debt:0,transactions:{items:[{id:743,kind:"transfer",direction:"out",counterparty:{name:"Получатель 451"},amount:1100,memo:"Подарок <img>",created_at}]}},
    "/api/v1/wallet/packages":{enabled:false,items:[]},
    "/api/v1/wallet/purchases":{items:[{id:"purchase-42",status:"pending",amount_kopecks:35000,coins:111,refunded_kopecks:0,created_at}]}
   };
   return r.fulfill({json:data[p]||{items:[],unread:0}});
 });
 try{
  await page.goto(base+"/wallet");
  const body=page.locator(".sn-wallet-body"), toggle=page.locator(".sw-options input");
  const text=()=>body.textContent();
  const hidden=async()=>{
    await page.getByText("Показать временно").waitFor();
    assert.doesNotMatch(await text(),/Получатель 451|purchase-42|Подарок|1850/);
    assert.equal(await page.locator(".sn-wallet-body table").count(),0);
  };
  const receipt=page.locator(".tx .sw-receipt");
  await receipt.waitFor();
  const dialog=page.locator("dialog.sw-sheet");
  await receipt.click();
  assert.match(await dialog.textContent(),/Получатель 451/);
  assert.match(await dialog.textContent(),/743/);
  assert.equal(await dialog.locator("img").count(),0);
  await page.keyboard.press("Escape");
  await page.locator(".purchase-history summary").click();
  await page.locator(".purchase-history .sw-receipt").click();
  assert.match(await dialog.textContent(),/purchase-42/);
  assert.match(await dialog.textContent(),/Ожидаем/);
  await dialog.getByText("Закрыть").click();
  if(process.env.WALLET_SHOTS)await page.screenshot({path:path.join(process.env.WALLET_SHOTS,"wallet-"+width+".png")});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await toggle.last().check();await toggle.first().check();await hidden();
  await page.reload();await hidden();
  assert.equal(await toggle.last().isChecked(),true);
  await page.getByText("Показать временно").click();await receipt.waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
  await hidden();
  owner=2;await page.reload();await receipt.waitFor();
  assert.equal(await toggle.last().isChecked(),false);
  if(await page.evaluate(()=>!!window.mangoWallet)){
    const preview=()=>page.evaluate(()=>window.mangoWallet.confirmTransfer({amount:1100,recipient:"Тест",kind:"person"}));
    for(const allow of [false,true]){
      const outcome=preview();
      await dialog.waitFor();
      assert.match(await dialog.textContent(),/уже было списание/);
      assert.match(await dialog.textContent(),/половины/);
      assert.equal(await preview(),false);
      await dialog.locator(allow?".primary":".ghost").click();
      assert.equal(await outcome,allow);
    }
  }
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log("PASS",width,"wallet, privacy and receipts");
 }catch(e){console.error(errors.slice(0,3), (await page.locator("body").innerText()).slice(0,140));throw e}finally{await page.close()}
}
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME_PATH});try{for(const w of [360,1280,320])await run(b,w)}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
