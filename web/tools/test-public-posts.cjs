// Browser-only fixture. No external content, real accounts or stored messages.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const root = path.resolve(__dirname, "../static");
const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/static/entry.css"><main style="padding-inline:12px"><div id="root" class="feed-page"></div></main>
<script type="module">
import {h,render} from "/static/vendor/preact/index.js";
import {Composer} from "/static/app/posts.js";
import {PublicPostSettings} from "/static/app/postprivacy.js";
import {setMe} from "/static/app/session.js";
setMe({id:51,username:"owner",privacy:{profile_visibility:"everyone"}});
render(h("div", null, h(Composer,{onPosted(){},compact:true}),h(PublicPostSettings)),document.querySelector("#root"));
</script>`;

(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try {
    const page=await browser.newPage({viewport:{width:390,height:820}});
    const errors=[];
    page.setDefaultTimeout(5000);
    page.on("pageerror",e=>errors.push(String(e)));
    let reads=0,writes=0;
    await page.route("**/*",route=>{
      const request=route.request(), url=new URL(request.url());
      if(url.origin!=="http://localhost")return route.abort();
      if(url.pathname==="/")return route.fulfill({body:html,contentType:"text/html"});
      if(url.pathname.startsWith("/static/")){
        const file=path.resolve(root,url.pathname.slice(8));
        if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
        return route.fulfill({status:404});
      }
      if(url.pathname==="/api/v1/users/me/public-posts"){
        if(request.method()==="GET")return route.fulfill({json:{count:9,revision:String(++reads).repeat(64),sample:[109,100]}});
        assert.equal(request.method(),"PATCH");
        assert.deepEqual(request.postDataJSON(),{revision:String(reads).repeat(64),confirm:true});
        if(++writes===1)return route.fulfill({status:409,json:{error:{code:"public_posts_changed",message:"reload"}}});
        return route.fulfill({json:{changed:9}});
      }
      return route.fulfill({json:{items:[],next_cursor:null}});
    });
    await page.goto("http://localhost/");
    await page.locator("#composer-text").fill("Тест");
    await page.getByText(/даже без подписки/).waitFor();
    const audience=page.getByLabel("Кто увидит запись");
    if(!await audience.isVisible())await page.locator(".composer-more").click();
    await audience.selectOption("only_me");
    await page.getByText("Сейчас запись видна только вам.").waitFor();
    assert.equal(reads+writes,0);
    const preview=()=>page.getByRole("button",{name:"Проверить записи"}).click();
    const confirm=()=>page.getByRole("button",{name:"Оставить только друзьям"}).click();
    await preview();
    await page.getByText("Записей для изменения — 9").waitFor();
    assert.equal(await page.getByText("№109").getAttribute("href"),"/p/109");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.getByRole("button",{name:"Отмена",exact:true}).click();
    assert.equal(writes,0);
    await preview();
    await confirm();
    await page.getByText(/Список записей изменился/).waitFor();
    await preview();
    await confirm();
    await page.getByText(/Изменено записей — 9/).waitFor();
    assert.equal(writes,2);
    assert.equal(reads,3);
    assert.deepEqual(errors,[]);
    console.log("OK: public audience, private audience, mobile layout, cancellation, conflict and successful confirmation");
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
