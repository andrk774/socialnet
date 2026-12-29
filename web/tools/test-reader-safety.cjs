// Isolated synthetic responses only. No external site, clipboard or user data.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const root=path.resolve(__dirname,"../static");
const origin="https://fixture.test";
const shell='<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><div id="app"></div><script type="module" src="/static/app/bundle.js"></script></html>';
const peer={id:7,username:"fixture",first_name:"Тeст",last_name:"",relationship:{status:"none"}};
const user={id:51,username:"owner",first_name:"Автор",last_name:"",email_verified:true,privacy:{profile_visibility:"everyone",friends_visibility:"friends",online_visibility:"friends",message_privacy:"friends",searchable:true}};
const post={id:101,author:peer,text:"Первая запись",audience:"everyone",photos:[],tracks:[],videos:[],documents:[],routes:[],poll:null,bookmarked:false,likes_count:731,shares_count:346,comments_count:0,my_reaction:"love",reactions:{love:731},created_at:"2005-11-01T12:00:00Z"};
async function check(browser,width){
  const page=await browser.newPage({viewport:{width,height:890},colorScheme:width<600?"dark":"light",serviceWorkers:"block"});
  page.setDefaultTimeout(9000);
  let removed=0,modified=0,sent=0,previewed=0;
  const message={conversation_id:12,id:21,created_at:new Date().toISOString(),sender_id:7,kind:"text",body:"Привет",attachments:[],encrypted:false};
  const errors=[], mine={...post,id:102,author:user,text:"Вторая запись",audience:"friends",my_reaction:null};
  page.on("pageerror",e=>errors.push(e.stack));
  await page.routeWebSocket("**/*",s=>s.close());
  await page.route("**/*",route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!==origin)return route.abort();
    if(p==="/fixture-preview")return route.fulfill({body:`<!doctype html><div id="app"></div><script type="module">
      import {h,render} from "/static/vendor/preact/index.js";
      import {GuestPosts} from "/static/app/readersafety.js";
      import {setMe} from "/static/app/session.js";
      setMe({id:51,username:"owner"});
      render(h("div",null,h(GuestPosts,{owner:7}),h(GuestPosts,{owner:51})),document.getElementById("app"));
    </script>`,contentType:"text/html"});
    if(req.resourceType()==="document")return route.fulfill({body:shell,contentType:"text/html"});
    if(p==="/static/app/bundle.js"&&process.env.SN_BUNDLE)return route.fulfill({path:process.env.SN_BUNDLE});
    if(p==="/static/entry.css"&&process.env.SN_CSS)return route.fulfill({path:process.env.SN_CSS});
    if(p.startsWith("/static/")){
      const file=path.resolve(root,p.slice(8));
      if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
      return route.fulfill({status:404});
    }
    const ok=json=>route.fulfill({json});
    if(p.endsWith("/auth/refresh"))return ok({access_token:"fixture"});
    if(p.endsWith("/users/me"))return ok(user);
    if(p.endsWith("/conversations"))return ok({items:[{id:12,kind:"direct",peer,last_message:message}]});
    if(p.endsWith("/important"))return ok({message_ids:[]});
    if(p.endsWith("/draft"))return ok({user_id:51,enabled:false,body:"",revision:1});
    if(p.endsWith("/messages")){
      if(req.method()!=="GET")sent++;
      return ok({items:[message]});
    }
    if(p.endsWith("/users/me/public-posts"))return ok({count:1,sample:[103]});
    if(p.endsWith("/posts/103"))return ok({...mine,id:103,audience:++previewed===1?"everyone":"only_me",photos:[{id:1},{id:2}]});
    if(p.endsWith("/users/7"))return ok(peer);
    if(p==="/api/v1/search")return ok({users:[peer],communities:[{id:81,name:peer.first_name,slug:"fans",members_count:100}]});
    if(p.endsWith("/account-labels"))return ok({items:[{id:7,kind:"",is_bot:false,verified:true}]});
    if(p.endsWith("/feed/news/preferences"))return ok({sources:[],enabled:false});
    if(p.endsWith("/post-drafts/personal"))return ok({revision:0,draft:{}});
    if(p==="/api/v1/feed")return ok({items:[post,mine],next_cursor:null});
    if(p.endsWith("/feed/preferences"))return ok({topics:[],hidden_topics:[],hidden_words:[],hidden_authors:[]});
    if(p.endsWith("/posts/101/reactions")&&req.method()==="DELETE"){removed++;return ok({likes_count:730});}
    if(p.endsWith("/posts/101"))return ok({...post,reactions:{love:730}});
    if(p.endsWith("/posts/102")&&req.method()==="PATCH"){
      assert.deepEqual(req.postDataJSON(),{audience:"everyone"}); modified++; return ok({...mine,audience:"everyone"});
    }
    return ok({items:[],next_cursor:null,unread:0});
  });
  try{
    const article=page.locator("article.post").first();
    const own=page.locator("article.post").nth(1);
    const checkbox=page.getByRole("checkbox",{name:"Скрывать число реакций и репостов"});
    await page.goto(origin+"/settings?tab=privacy");
    await checkbox.check();
    await page.getByText("Семейная тренировка безопасности").click();
    await page.getByRole("button",{name:"Соглашусь пойти один"}).click();
    await page.getByText(/Попробуй ещё раз.*Просьба скрыть/).waitFor();
    await page.getByRole("button",{name:"Откажусь и расскажу взрослому"}).click();
    await page.getByText(/Верно.*Просьба скрыть/).waitFor();
    await page.goto(origin+"/");
    await article.locator(".post-head time").filter({hasText:"2005"}).waitFor();
    await article.locator(".user-link bdi").filter({hasText:"@fixture"}).waitFor();
    await article.getByLabel("Страница подтверждена в SocialNet").waitFor();
    assert.equal(await own.locator(".user-link bdi").count(),0);
    assert.doesNotMatch(await article.locator(".post-actions").innerHTML(),/731|346/);
    await article.getByRole("button",{name:"Действия записи"}).click();
    assert.equal(await article.getByText(/Реакции · 731/).count(),0);
    await article.getByRole("button",{name:"Статистика",exact:true}).click();
    await article.getByText("Реакции · 731 · Репосты · 346").waitFor();
    await article.getByRole("button",{name:/также исключить её/}).click();
    await article.getByText("Реакции · 730 · Репосты · 346").waitFor();
    assert.equal(removed,1);
    await article.locator(".post-comment-action").click();
    await article.getByText(/Отвечаете как Автор.*@owner.*ответ будет публичным/).waitFor();
    await own.getByRole("button",{name:"Действия записи"}).click();
    await own.locator("select.chip-select").selectOption("everyone");
    await own.getByText(/даже без подписки/).waitFor();
    assert.equal(modified,1);
    await page.goto(origin+"/im/u/7");
    await page.getByText(/@fixture.*Не в друзьях/).waitFor();
    await page.goto(origin+"/im/12");
    await page.locator(".chat-identity").getByText(/@fixture.*Не в друзьях/).waitFor();
    await page.getByRole("button",{name:"Прикрепить",exact:true}).first().click();
    await page.getByText(/Перед отправкой документа скройте/).waitFor();
    await page.getByText("Предложить место встречи без GPS").click();
    const add=page.getByRole("button",{name:"Добавить в черновик",exact:true});
    assert(await add.isDisabled());
    await page.getByPlaceholder("У входа в центральную библиотеку").fill("У библиотеки");
    await add.click();
    assert.equal(await page.getByRole("textbox",{name:"Сообщение",exact:true}).inputValue(),"Предлагаю встретиться — У библиотеки");
    assert.equal(sent,0);
    await page.goto(origin+"/search?q=test");
    await page.getByText("Профиль · @fixture").waitFor();
    await page.getByText(/Сообщество · \/c\/fans/).waitFor();
    await page.goto(origin+"/settings?tab=privacy");
    assert(await checkbox.isChecked());
    await checkbox.uncheck();
    await page.goto(origin+"/");
    await article.locator(".reaction-count").filter({hasText:"731"}).waitFor();
    await article.locator(".post-share-action").filter({hasText:"346"}).waitFor();
    await page.goto(origin+"/fixture-preview");
    const review=page.getByRole("button",{name:"Проверить открытые записи и фото"});
    await review.click();
    await page.getByText(/Фото · 2/).waitFor();
    assert.equal(await page.locator('a[href="/p/103"]').count(),1);
    await review.click();
    await page.getByText(/Не удалось сверить список/).waitFor();
    assert.equal(await page.locator('a[href="/p/103"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS",width,"reading preference, statistics, reaction undo, identity, search, original date, reply audience, audience change, family exercise, meeting draft, guest review");
  }catch(e){
    console.error(errors.slice(0,3),(await page.locator("body").innerText()).slice(0,1250));
    throw e;
  }finally{await page.close();}
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try{for(const width of [390,1130])await check(browser,width);}finally{await browser.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
