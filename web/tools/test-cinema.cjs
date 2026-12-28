// Run after make web. Playwright only sees a synthetic local session and never contacts studios.
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(process.env.STATIC_ROOT || path.join(__dirname,"../static"));
const shell = `<!doctype html><html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/static/entry.css">
<div id="app"></div><script type="module" src="/static/app/bundle.js"></script></html>`;
const fixture = {
  "/api/v1/auth/refresh":{access_token:"fixture"},
  "/api/v1/users/me":{id:1,username:"fixture",first_name:"Олег",last_name:"",email_verified:true},
  "/api/v1/video-feed":{items:[],next_cursor:null},
};
const base="https://social.test";
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    for (const mobile of [true,false]) {
      const page = await browser.newPage({
        viewport:{width:mobile?360:1340,height:870},hasTouch:mobile,isMobile:mobile,
        colorScheme:mobile?"light":"dark",serviceWorkers:"block"
      });
      const errors=[],external=[],requests=[];
      page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
      page.setDefaultTimeout(7000);
      await page.route("**/*",route=>{
        const {origin,pathname} = new URL(route.request().url());
        if (origin!==base) {external.push(origin);return route.abort()}
        requests.push(pathname);
        if (pathname==="/videos") return route.fulfill({contentType:"text/html",body:shell});
        if (pathname==="/static/entry.css" || pathname==="/static/app/bundle.js")
          return route.fulfill({path:root+pathname.slice(7)});
        return route.fulfill({json:fixture[pathname] || {items:[]}});
      });
      await page.goto(base+"/videos?cinema=1");
      const cinema = page.locator(".sn-cinema"), rows = cinema.locator(".cinema-list > li");
      const heading=async title=>cinema.getByRole("heading",{name:new RegExp("^"+title)}).waitFor();
      const choose=async label=>cinema.getByRole("link",{name:label,exact:true}).click();
      const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        [...document.querySelectorAll(".sn-cinema li, .sn-cinema nav")].every(el=>el.scrollWidth<=el.clientWidth+1)),true);
      await heading("Российское кино");
      assert.equal(await rows.count(),6);
      assert.equal(await page.getByRole("button",{name:"Кино",exact:true}).getAttribute("aria-pressed"),"true");
      assert.equal(await cinema.locator("iframe, img, video, audio, embed, object").count(),0);
      if (process.env.SCREENSHOT_DIR)
        await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,mobile?"mobile.png":"desktop.png")});
      await choose("Все страны");
      await heading("Кино разных стран");
      assert.equal(await rows.count(),10);
      const links=await rows.locator("a").evaluateAll(els=>els.map(a=>({
        href:a.href,newTab:a.target==="_blank",rel:a.rel,policy:a.referrerPolicy,label:a.getAttribute("aria-label")
      })));
      assert.equal(new Set(links.map(l=>l.href)).size,10);
      for (const link of links) {
        const url=new URL(link.href);
        assert.equal(url.protocol,"https:");
        assert(["www.mosfilm.ru","www.ghibli.jp","www.pixar.com"].includes(url.host));
        assert.equal(url.search+url.hash,"");
        assert(link.newTab && link.rel.includes("noopener") && link.rel.includes("noreferrer") && link.label);
        assert.equal(link.policy,"no-referrer");
      }
      for (const width of mobile?[320,360,390]:[768,1340]) {
        await page.setViewportSize({width,height:870});
        await fit();
      }
      await cinema.getByRole("link",{name:"Япония",exact:true}).press("Enter");
      await heading("Японское кино");
      assert.equal(await rows.count(),2);
      assert.equal(new URL(page.url()).searchParams.get("country"),"jp");
      await choose("США");
      await heading("Американское кино");
      assert.equal(await rows.count(),2);
      await page.goBack();
      await heading("Японское кино");
      await page.goto(base+"/videos?cinema=1&country=unknown");
      await heading("Российское кино");
      assert(!requests.includes("/api/v1/video-feed"));
      assert.deepEqual(external,[]);
      await page.locator(".hub-tabs").getByRole("button",{name:"Главная",exact:true}).click();
      await page.locator(".hub-search").waitFor();
      assert.equal(await cinema.count(),0);
      await page.locator(".hub-tabs").getByRole("button",{name:"Кино",exact:true}).click();
      await heading("Российское кино");
      assert.equal(page.url(),base+"/videos?cinema=1");
      assert.deepEqual(errors,[]);
      console.log("PASS",mobile?"touch":"desktop","cinema, filters, links, navigation, layout");
      await page.close();
    }
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
