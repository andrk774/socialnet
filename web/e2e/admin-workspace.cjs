// Run after tsc. All traffic is fulfilled in-memory or served from web/static.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1024,height:860}});
    const errors = [];
    let reads = 0;
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(8000);
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== "https://preview.test" || request.method() !== "GET") {
        errors.push(request.url());
        return route.abort();
      }
      if (url.pathname === "/") return route.fulfill({contentType:"text/html",body:`<!doctype html>
        <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
        <link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/projects.css">
        <link rel="stylesheet" href="/static/admin-workspace.css">
        <section class="admin"><mango-projects></mango-projects><div id="workspace"></div></section>
        <script type="module">
          import {h,render} from '/static/vendor/preact/index.js';
          import {StatsTab} from '/static/app/admin-workspace.js';
          import {setMe} from '/static/app/session.js';
          const user = Number(location.search.slice(1));
          setMe({id:user, permissions:user===1?['analytics.read','system.read']:['analytics.read']});
          render(h(StatsTab,{user}),document.getElementById('workspace'));
        </script>`});
      if (url.pathname.startsWith("/static/")) {
        return route.fulfill({path:path.join(__dirname,"..",url.pathname)});
      }
      if (url.pathname === "/api/v1/admin/stats") return route.fulfill({json:{
        users:++reads, users_new_24h:4, comments_24h:10, posts_24h:1, messages_24h:12
      }});
      if (url.pathname === "/api/v1/admin/system") return route.fulfill({json:{
        database_ok:true, websockets:10, mean_latency_ms:24, errors_5xx:2
      }});
      return route.abort();
    });
    await page.goto("https://preview.test/?1");
    const button = name => page.getByRole("button",{name,exact:true});
    const select = page.getByRole("combobox",{name:"Рабочее пространство"});
    const users = page.locator('[data-widget="users"]');
    const first = page.locator("[data-widget]").first();
    await users.waitFor();
    assert.equal(await first.getAttribute("data-widget"),"users");
    await button("Обновить").click();
    await page.locator(".workspace-delta").first().waitFor();
    await button("Настроить виджеты").click();
    await users.dragTo(page.locator('[data-widget="users_new_24h"]'));
    await button("Расширить · Пользователей").click();
    await page.getByRole("checkbox",{name:"Документов"}).uncheck();
    await page.getByLabel("Новое пространство").fill("Утренняя смена");
    await button("Сохранить копию").click();
    await page.reload();
    await users.waitFor();
    assert.equal(await first.getAttribute("data-widget"),"users_new_24h");
    assert.equal(await select.inputValue(),"1");
    assert.match(await users.getAttribute("class"),/wide/);
    assert.equal(await page.locator('[data-widget="documents"]').count(),0);
    await select.selectOption("0");
    assert.equal(await first.getAttribute("data-widget"),"users");
    await page.setViewportSize({width:360,height:760});
    await page.goto("https://preview.test/?2");
    await users.waitFor();
    assert.equal(await select.locator("option").count(),1);
    assert.equal(await page.locator('[data-widget="websockets"]').count(),0);
    await button("Настроить виджеты").click();
    await button("Позже · Пользователей").click();
    await button("Отмена").click();
    assert.equal(await first.getAttribute("data-widget"),"users");
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.deepEqual(errors,[]);
    console.log("Dashboard refresh, layout copies, drag, resize, keyboard controls, mobile permissions OK");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode=1; });
