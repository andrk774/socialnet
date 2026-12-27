// Exercise the real, embedded web client against an isolated in-memory feed.
// Run from the project root after building web/static/app.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "../static");
const origin = "http://localhost:39237";
const me = { id: 1, username: "alina", first_name: "Алина", last_name: "Весна", email_verified: true };
const author = { ...me, id: 2, username: "nikita", first_name: "Никита", last_name: "Белов",
  city: "Екатеринбург", relationship: { status: "friends", can_write: true } };
const now = new Date().toISOString();
const photo = { id: 1, url: "/static/login-people.png", thumb_url: "/static/login-people.png" };
const post = { id: 11, author, created_at: now, audience: "everyone", text: "Прогулка по городу",
  photos: Array.from({length: 7}, (_, i) => ({...photo, id: i+1})), videos: [], documents: [], tracks: [],
  reactions: {}, likes_count: 0, comments_count: 1 };
const comment = {id: 20, author, text: "До встречи!", created_at: now, likes_count: 0, replies_count: 0,
  photos: [], tracks: [], videos: [], documents: []};

async function run(){
  const browser = await chromium.launch({ channel:process.env.CHROME_CHANNEL || undefined });
  try {
    const page = await browser.newPage({locale:"ru-RU", serviceWorkers:"block", hasTouch:true});
    page.setDefaultTimeout(5000);
    const errors = [], writes = [];
    const get = selector => page.locator(selector);
    const save = async name => {
      if(process.env.FEED_SHOTS) await page.screenshot({path:path.join(process.env.FEED_SHOTS, name+".png")});
    };
    let prefs = { topics:[], hidden_topics:[], hidden_words:[], hidden_authors:[], onboarding_done:false };
    page.on("pageerror", err => errors.push(err.message));
    await page.routeWebSocket(/.*/, () => {});
    await page.route("**/*", route => {
      const req = route.request(), url = new URL(req.url()), key = url.pathname;
      if(url.origin !== origin) return route.abort();
      if(key.startsWith("/static/")){
        const file = path.resolve(root,key.slice(8));
        return file.startsWith(root+path.sep) && fs.existsSync(file) ? route.fulfill({path:file}) : route.abort();
      }
      if(!key.startsWith("/api/"))return route.fulfill({path:path.join(root,"index.html")});
      const api = key.slice(7), send = json => route.fulfill({json});
      if(req.method() !== "GET" && req.headers()["content-type"]?.includes("application/json"))
        writes.push([api,req.postDataJSON()]);
      if(api==="/auth/refresh")return send({access_token:"test-fixture"});
      if(api==="/users/me")return send(me);
      if(api==="/users/by-username/nikita")return send(author);
      if(api==="/users/2/showcase")return send({settings:{theme:"default"},years:1,sections:[]});
      if(api==="/feed/preferences"){
        if(req.method()==="PUT")prefs={...req.postDataJSON(),onboarding_done:true};
        return send(prefs);
      }
      if(api==="/feed/news/preferences")return send({enabled:false,sources:[],shared:false,career:false});
      if(api==="/stories/feed")return send({items:[{author,stories:[{id:3,author,photo,created_at:now}]}]});
      if(api==="/feed" || api==="/users/2/posts")return send({items:[post]});
      if(api==="/post-drafts/personal")return send({revision:0,data:{}});
      if(api==="/media")return send(photo);
      if(api==="/posts/11/comments")return send(req.method()==="POST"?{id:21}:{items:[comment]});
      if(api==="/reports")return send({id:49});
      if(api==="/ads/serve")return route.fulfill({status:204});
      if(api.endsWith("/reviews"))return send({items:[],rating:{count:0}});
      return send({items:[],total:0,unread:0,unread_count:0,groups:[],communities:[],users:[],friends:[]});
    });
    const checkWidth = async name => {
      const result = await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth]);
      assert(result[0]<=result[1]+1, name+" overflow "+result.join("/"));
    };
    await page.goto(origin);
    await get(".feed-page .post").waitFor();
    await get(".story-author").waitFor();
    const sizes=[320,360,390,412,430,768,1440];
    for(const w of sizes){
      await page.setViewportSize({width:w,height:844});
      await checkWidth("feed");
      const top=(await get(".post").boundingBox()).y;
      assert(top < (w<=760?330:390), "Too much space above the feed at "+w+"px: "+top);
      assert.equal(await get(".quick-chats-launch").isVisible(),w>760);
      assert.equal(await get(".composer-bar").isVisible(),false);
    }
    await page.setViewportSize({width:390,height:844});
    await save("grid");
    const input=get("#composer-text");
    await input.fill("Мой черновик");
    await get(".composer-more").click();
    await page.getByLabel("Кто увидит запись").selectOption("only_me");
    await get('.composer input[accept^="image"]').setInputFiles(path.join(root,"login-people.png"));
    await get(".composer-photos img").waitFor();
    for (const width of [320,360,390]) {
      await page.setViewportSize({width,height:844});
      await checkWidth("editor");
    }
    await save("editor");
    await get(".composer-more").click();
    await page.getByRole("button",{name:"Подписки",exact:true}).click();
    await get(".post").waitFor();
    assert.equal(await input.inputValue(),"Мой черновик");
    assert(await get(".composer-photos img").isVisible());
    await get(".feed-options").click();
    await get(".interest-chips button").first().waitFor();
    await save("preferences");
    const panel=get(".feed-options-panel");
    for (const width of [320,360,390]) {
      await page.setViewportSize({width,height:844});
      assert(await panel.evaluate(n=>n.scrollWidth<=n.clientWidth+1), "Overflow in preferences at "+width);
    }
    await panel.getByRole("button",{name:"музыка",exact:true}).click();
    await Promise.all([page.waitForResponse(r=>r.url().includes("/feed?mode=")),
      panel.getByRole("button",{name:"Сохранить интересы"}).click()]);
    assert.deepEqual(prefs.topics,["музыка"]);
    await page.keyboard.press("Escape");
    await panel.waitFor({state:"hidden"});
    assert.equal(await input.inputValue(),"Мой черновик");
    await get(".composer-more").click();
    assert.equal(await page.getByLabel("Кто увидит запись").inputValue(),"only_me");
    await get(".composer-more").click();
    assert.equal(await get(".post-photos a").count(),5);
    assert.equal(await get(".photo-overflow").innerText(),"+2");
    await get(".post-photos a").last().click();
    await get(".photo-expand").click();
    await get(".photo-focus").waitFor();
    await page.keyboard.press("End");
    assert.equal((await get(".photo-toolbar [role=status]").innerText()).trim(),"7 / 7");
    await page.keyboard.press("Escape");
    await get(".photo-viewer").waitFor({state:"hidden"});
    await get(".post-options-toggle").click();
    await get(".post-options").getByText("Пожаловаться",{exact:true}).click();
    for (const width of [320,360,390]) {
      await page.setViewportSize({width,height:844});
      await checkWidth("report");
    }
    await get(".post-options").getByText("Отправить жалобу").click();
    await get(".post-options").getByText(/№49/).waitFor();
    assert(writes.some(([api,data])=>api==="/reports"&&data.target_id===post.id));
    await get(".post-options-toggle").click();
    await get(".post-comment-action").click();
    await get(".comment-author-label").waitFor();
    const message=get(".comment-form input");
    await message.fill("Спасибо");
    await get(".comment-meta").getByText("Ответить").click();
    assert.equal(await message.inputValue(),"Спасибо");
    assert(await message.evaluate(i=>i===document.activeElement));
    await checkWidth("comments");
    await save("comments");
    await get(".comment-form .primary").click();
    await page.waitForFunction(()=>document.querySelector(".comment-form input")?.value==="");
    assert(writes.some(([api,data])=>api==="/posts/11/comments" && data.reply_to_id===20));
    await page.goto(origin+"/u/nikita");
    await get(".profile-more summary").waitFor();
    await get('.profile[data-showcase="default"]').waitFor();
    for(const w of sizes){
      await page.setViewportSize({width:w,height:780});
      await checkWidth("profile");
      await get(".profile-more summary").click();
      await get(".profile-action-panel").waitFor();
      await checkWidth("profile menu");
      await page.keyboard.press("Escape");
      await get(".profile-action-panel").waitFor({state:"hidden"});
    }
    assert.deepEqual(errors,[]);
    console.log("OK: feed and profile, "+sizes.join(", ")+"px, editor, attachment, preferences, gallery, report, reply");
  } finally { await browser.close(); }
}
run().catch(err=>{console.error(err);process.exitCode=1});
