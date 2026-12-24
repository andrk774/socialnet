// Run via TestFrontendCommunityTemplates against the local Go API and a test PostgreSQL.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const base=process.argv[2];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 const errors=[];
 try {
  for(const [locale,width] of [["ru",390],["en",1280]]){
   const page=await browser.newPage({viewport:{width,height:840}});
   page.setDefaultTimeout(20000);
   page.on("pageerror",e=>errors.push(e.message));
   // Set the browser preference before the first app render. The previous
   // page's delayed locale effect can otherwise overwrite the next language.
   await page.addInitScript(lang=>localStorage.setItem("sn-locale",lang),locale);
   // Log in on a same-origin static document. Starting the app first loads
   // a second API instance whose account-change listener redirects to /.
   await page.goto(base+"/static/app/api.js");
   await page.evaluate(async ()=>{
    const api=await import("/static/app/api.js");
    await api.login("templatetest@example.com","password-templatetest");
   });
   await page.goto(base+"/communities");
   const launch=page.getByRole("button",{name:locale==="ru"?"Создать сообщество":"Create community",exact:true});
   await launch.click();
   assert.equal(await page.locator('html').getAttribute('lang'),locale);
   const modal=page.locator("dialog.community-create");
   const template=modal.locator("select").first(),visibility=modal.locator("select").last();
   const about=modal.locator("textarea");
   await modal.locator("input").first().fill("Working group "+locale);
   await modal.locator("input").last().fill("sample_"+locale);
   assert.equal(await template.inputValue(),"");
   assert.equal(await visibility.inputValue(),"open");
   await template.selectOption("club");
   assert.equal(await visibility.inputValue(),"open");
   assert.match(await about.inputValue(),locale==="ru"?/Клуб/:/club/);
   await template.selectOption("school");
   assert.equal(await visibility.inputValue(),"closed");
   await about.fill("My own description");
   await template.selectOption("company");
   assert.equal(await about.inputValue(),"My own description");
   assert.equal(await visibility.inputValue(),"closed");
   assert.equal(await modal.locator("details").count(),2);
   await modal.locator("summary").first().click();
   const preview=await modal.locator("details").first().locator("p").innerText();
   assert.equal(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
   if(process.env.E2E_SCREENSHOTS)await page.screenshot({path:process.env.E2E_SCREENSHOTS+"/create-group-"+locale+".png"});
   const saved=page.waitForResponse(r=>r.request().method()==="POST"&&r.url()===base+"/api/v1/communities");
   await modal.locator("button.primary").click();
   const response=await saved;
   assert.equal(response.status(),201);
   const group=await response.json();
   assert.equal(group.description,"My own description");
   assert.equal(group.visibility,"closed");
   await modal.waitFor({state:"hidden"});
   const topics=await page.evaluate(async id=>(await import("/static/app/api.js")).get("/communities/"+id+"/topics"),group.id);
   assert.equal(topics.items.length,2);
   assert.equal(topics.items[0].body,preview);
   assert.equal(topics.items[0].pinned,true);
   await launch.click();
   assert.equal(await template.inputValue(),"");
   assert.equal(await about.inputValue(),"");
   assert.equal(await modal.locator("details").count(),0);
   await page.close();
   console.log(locale,width,"OK");
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
