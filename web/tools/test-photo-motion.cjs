const path = require("node:path");
const fs = require("node:fs");
const assert = require("node:assert/strict");
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(process.env.STATIC_ROOT || path.join(__dirname,"../static"));
const photos = Array.from({length:7}, (_,i) => ({
  id:String(i+1), created_at:new Date(2026,4,16-i).toISOString(), archived:false, album_id:null,
  url:"/media/"+i+".svg",thumb_url:"/media/"+i+".svg",description:""
}));
const animations = {enabled:true,carousel:"slide",navigation:"glow",heart:"classic",revision:1};
async function fixture(page) {
  await page.route("**/*", route=>{
    const url = new URL(route.request().url()).pathname;
    if(url==="/photos" || url==="/p/7") return route.fulfill({contentType:"text/html",body:
      '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/entry.css"><body><div id="app"></div><script type="module" src="/static/app/bundle.js"></script></body></html>'});
    if(url==="/static/entry.css" || url==="/static/app/bundle.js") return route.fulfill({path:root+url.slice(7)});
    if(url.startsWith("/media/")) {
      const i=Number(url.split("/").pop().split(".")[0]);
      return route.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="660" height="440"><rect width="100%" height="100%" fill="hsl('+i*52+',45%,45%)"/><circle cx="190" cy="175" r="98" fill="#ffffff55"/><text x="300" y="250" font-size="70" fill="white">'+(i+1)+'</text></svg>'});
    }
    const data = {
      "/api/v1/auth/refresh":{access_token:"fixture"},
      "/api/v1/users/me":{id:1,username:"fixture",first_name:"Fixture",last_name:"",animations},
      "/api/v1/users/me/animations":animations,
      "/api/v1/photos":{items:photos,next_cursor:null},
      "/api/v1/posts/7":{id:7,author:{id:2,username:"author",first_name:"Author",last_name:""},
        text:"Fixture",created_at:photos[0].created_at,photos,tracks:[],videos:[],documents:[],routes:[],
        poll:null,audience:"everyone",bookmarked:false,likes_count:0,comments_count:0,my_reaction:null,reactions:{}},
      "/api/v1/posts/7/reactions":{items:[],likes_count:route.request().method()==="POST"?1:0}
    };
    return route.fulfill({json:data[url]||{items:[]}});
  });
}
(async()=>{
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    for (const mobile of [true,false]) {
      const page=await browser.newPage({viewport:{width:mobile?390:1340,height:855},hasTouch:mobile,isMobile:mobile,serviceWorkers:"block"});
      const errors=[];
      page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
      page.setDefaultTimeout(5500);
      await fixture(page);
      await page.goto("https://social.test/photos");
      const stage=page.locator(".sn-strip-stage");
      await stage.waitFor();
      const front = async n=>page.locator('.sn-front img[src="/media/'+n+'.svg"]').waitFor();
      await front(0);
      assert.equal(await page.locator(".sn-frame").count(),5);
      assert.equal(await page.locator(".photo-tile").count(),7);
      assert.notEqual(await stage.evaluate(el=>getComputedStyle(el).perspective),"none");
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      assert.notEqual(await page.locator(".photo-tile").nth(2).evaluate(e=>getComputedStyle(e).animationDelay),"0s");
      const shot=async name=>{if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,name+"-"+mobile+".png")})};
      await shot("carousel");
      await page.locator(".sn-strip-controls button").last().click();
      await front(1);
      await page.keyboard.press("ArrowLeft");await front(0);
      await page.locator(".sn-strip-switch button").last().click();
      assert.equal(await page.locator(".sn-frame").count(),3);
      await page.waitForTimeout(440);
      await shot("stack");
      const drag=async (element,dx,dy=0)=>{
        const box=await element.boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        if(mobile) {
          const client=await page.context().newCDPSession(page);
          const touch=(type,x,y)=>client.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x,y}]});
          await touch("touchStart",x,y);
          for(let i=1;i<=5;i++)await touch("touchMove",x+dx*i/5,y+dy*i/5);
          await touch("touchEnd");
          await client.detach();
        } else {
          await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:6});await page.mouse.up();
        }
      };
      await drag(stage,-104);await front(1);
      assert.equal(await page.locator("dialog[open]").count(),0);
      await page.waitForTimeout(460);
      await page.locator(".sn-front").click();
      const viewer=page.locator(".photo-view-image");
      await viewer.waitFor();
      const active=async n=>viewer.locator('>img[src="/media/'+n+'.svg"]').waitFor();
      await active(1);
      assert.equal(await viewer.locator(".sn-gallery-peek").count(),2);
      await drag(viewer,-100);await active(2);
      await page.keyboard.press("ArrowLeft");await active(1);
      const level = async intensity=>page.evaluate(intensity=>{
        const key="mango.ui.social.v1.1";
        localStorage.setItem(key,JSON.stringify({intensity,off:[]}));
        window.dispatchEvent(new StorageEvent("storage",{key}));
      },intensity);
      await level("soft");
      await page.locator('.sn-photo-strip[data-animate="soft"]').waitFor();
      await drag(viewer,-100);await active(2);
      await level("off");
      await page.locator('.sn-photo-strip[data-animate="off"]').waitFor();
      await page.keyboard.press("ArrowLeft");await active(1);
      await level("full");
      await page.locator('.sn-photo-strip[data-animate="full"]').waitFor();
      await page.emulateMedia({reducedMotion:"reduce"});
      await page.locator('.sn-photo-strip[data-animate="off"]').waitFor();
      assert.equal(await viewer.locator(".sn-gallery-peek").count(),0);
      await drag(viewer,-100);await active(2);
      await page.keyboard.press("Escape");
      await viewer.waitFor({state:"detached"});
      await page.emulateMedia({reducedMotion:"no-preference"});
      await page.reload();
      await page.locator('.sn-photo-strip[data-view="stack"]').waitFor();
      if (mobile) {
        await page.locator(".tabbar .tab[aria-haspopup]").click();
        await page.locator(".tabbar.open-more").waitFor();
        assert.equal(await page.locator(".tabbar").evaluate(el=>el.style.getPropertyValue("--sn-tab-x")),"90%");
        await page.keyboard.press("Escape");
      }
      await page.goto("https://social.test/p/7");
      const like=page.locator(".post-actions .react-wrap > button").first();
      await like.waitFor();
      await page.evaluate(()=>{
        window.particles=0;
        document.addEventListener("animationstart",e=>{
          if (e.animationName==="sn-like-flight" && e.target.closest(".post-actions")) window.particles++;
        });
      });
      await like.click();
      await page.waitForFunction(()=>window.particles===10);
      await like.click();
      await page.locator('.post-actions .react-wrap > button[aria-pressed="false"]').waitFor();
      assert.equal(await page.evaluate(()=>window.particles),10);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log("PASS", mobile?"mobile":"desktop");
    }
  } finally { await browser.close() }
})().catch(e=>{console.error(e);process.exitCode=1});
