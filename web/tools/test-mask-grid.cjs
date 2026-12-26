// Exercise the production CSS cascade, including buttons inside .content.
const {chromium} = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");
const assets = path.resolve(__dirname, "../static");
const origin = "https://masks.test";
const html = `<!doctype html><html lang="ru"><link rel="stylesheet" href="/static/entry.css">
<div class="shell" data-motion="on"><main class="content"><div class="conference">
<div class="conf-body"><main style="flex:1"></main><aside class="conf-panel">
<h2>Маски и эмодзи</h2><div id="picker"></div></aside></div></div></main></div>
<script type="module">
 import {h, render} from "/static/vendor/preact/index.js";
 import {MaskPicker} from "/static/app/mask-picker.js";
 render(h(MaskPicker, {mode:"conference", value:"", select:id=>window.chosen=id}),
   document.getElementById("picker"));
</script></html>`;

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try {
    for (const width of [1280,390]) {
      const page=await browser.newPage({viewport:{width,height:900},serviceWorkers:"block"});
      page.setDefaultTimeout(6000);
      await page.route("**/*",route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin) return route.abort();
        if(url.pathname==="/") return route.fulfill({contentType:"text/html",body:html});
        if(!url.pathname.startsWith("/static/")) return route.abort();
        return route.fulfill({path:path.join(assets,url.pathname.slice(8))});
      });
      await page.goto(origin);
      const tile=page.getByRole("button",{name:"Маска · Нимб",exact:true});
      await tile.scrollIntoViewIfNeeded();
      assert(await tile.evaluate(el=>[...el.parentNode.querySelectorAll("button img")].every(img=>{
        const r=img.getBoundingClientRect(), card=img.parentElement.getBoundingClientRect();
        return r.top >= card.top-1 && r.bottom <= card.bottom+1;
      })), "Thumbnail crosses a button boundary at width "+width);
      await tile.click();
      assert.equal(await page.evaluate(()=>window.chosen),"😇");
      await page.close();
      console.log("PASS mask gallery",width);
    }
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
