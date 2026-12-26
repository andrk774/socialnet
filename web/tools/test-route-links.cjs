// Exercise real anchor clicks with delayed, synthetic ride data. No external requests.
const assert = require("node:assert/strict");
const path = require("node:path");
const {chromium} = require("playwright");

const origin = "https://routes.test";
const root = path.resolve(__dirname, "../static");
const html = `<!doctype html><html lang="ru"><meta charset="utf-8">
<link rel="stylesheet" href="/static/entry.css"><main id="app"></main>
<script type="module">
  import {h, render} from "/static/vendor/preact/index.js";
  import {usePath} from "/static/app/router.js";
  import {RidesPage} from "/static/app/rides.js";
  import {setMe} from "/static/app/session.js";
  setMe({id: 1, username: "anna"});
  function App(){
    const route = usePath();
    if (route === "/rides") return h(RidesPage);
    if (route !== "/") return h("p", {id:"unexpected"}, "Wrong client route");
    return h("nav", {}, [
      h("a", {href:"/trails"}, "Каталог"),
      h("a", {href:"/trails/demo?unit=km"}, "Маршрут"),
      h("a", {href:"/rides#ride-16"}, "Подвоз")
    ]);
  }
  render(h(App), document.querySelector("#app"));
</script></html>`;
const items = Array.from({length:20}, (_, i) => ({
  id:i+1, driver:{id:i+2,username:"driver"+i,first_name:"Илья",last_name:"Орлов"},
  from:"Площадь",to:"Озеро",departs_at:"2027-04-15T09:00:00Z",seats:3,taken:1,pending:0
}));

(async()=>{
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:390,height:710},serviceWorkers:"block"});
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(6000);
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      const p = url.pathname;
      if (p.startsWith("/static/")) return route.fulfill({path:path.join(root,p.slice(8))});
      if (p === "/api/v1/rides") {
        await new Promise(resolve => setTimeout(resolve,120));
        return route.fulfill({json:{items}});
      }
      if (p === "/" || p === "/rides") return route.fulfill({contentType:"text/html",body:html});
      if (p === "/trails" || p === "/trails/demo") {
        return route.fulfill({contentType:"text/html", body:'<h1 id="server">Catalog</h1>'});
      }
      return route.abort();
    });
    const failures = [];
    for (const href of ["/trails","/trails/demo?unit=km"]) {
      await page.goto(origin+"/");
      await page.locator('a[href="'+href+'"]').click();
      await page.locator("#server, #unexpected").waitFor();
      if (page.url()!==origin+href || !(await page.locator("#server").count())) failures.push("Intercepted "+href);
    }
    const checkRide = async how => {
      await page.locator("#ride-16").waitFor();
      await page.waitForFunction(()=>{
        const box=document.getElementById("ride-16").getBoundingClientRect();
        return box.top>=0 && box.bottom<=innerHeight;
      },null,{timeout:1800}).catch(()=>failures.push("Ride out of view on "+how));
    };
    await page.goto(origin+"/");
    await page.evaluate(()=>window.sameDocument=true);
    await page.locator('a[href="/rides#ride-16"]').click();
    await checkRide("notification click");
    if (page.url()!==origin+"/rides#ride-16") failures.push("Lost ride fragment");
    assert.equal(await page.evaluate(()=>window.sameDocument),true);
    await page.goto(origin+"/");
    await page.goto(origin+"/rides#ride-16");
    await checkRide("direct load");
    assert.deepEqual(errors,[]);
    assert.deepEqual(failures,[]);
    console.log("PASS catalog + detail documents, SPA notification link and direct ride anchor after async loading");
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
