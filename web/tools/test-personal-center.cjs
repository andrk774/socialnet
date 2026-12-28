// Run after make web. Every API response is synthetic. No external requests.
const assert=require("node:assert/strict");
const path=require("node:path");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(process.env.STATIC_ROOT||path.join(__dirname,"../static"));
const base="https://personal.test";
const view=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/static/entry.css"><link rel="stylesheet" href="/static/personal-center.css">
<main style="max-width:680px;padding:14px"><sn-personal></sn-personal></main></html>`;
async function boot(){
  const {startPersonal,personalExport}=await import("/static/app/personal-center.js");
  const id=n=>"a8d0b798-0254-4340-8317-11f93bbe671"+n;
  const tracks=[["А","Обычная"],["А","Похожая"],["Б","Скрытая"],["В","Новая"]].map(([artist,title],i)=>({artist,title,id:id(i)}));
  const prefs={hidden:[id(2)],subscriptions:["а"],recent:[tracks[1]],genres:{[id(0)]:"Рок",[id(3)]:"Джаз"}};
  const posts=["#музыка <img src=x>","#фото проверка","#фото скрыто","#игры","#спорт"].map((text,i)=>({
    id:10+i,text,audience:i===3?"friends":"everyone",author:{id:i+1,username:"user"+i},created_at:"2026-01-0"+(i+1),
  }));
  const fixture={
    "/users/me":{id:1,privacy:{profile_visibility:"everyone",searchable:false,online_visibility:"only_me"},email:"private"},
    "/feed?mode=recommendations&limit=30":{items:posts},
    "/feed/preferences":{topics:["музыка"],hidden_topics:["спорт"],hidden_words:["скрыто"],hidden_authors:[]},
    "/music/catalog":{items:tracks},"/music/preferences":prefs
  };
  const films=[
    ["orbit","us","Робот"],["forest","jp","Лес"],["waves","ru","Море"],["bridge","ru","Мост"],["boat","ru","Корабль"]
  ].map(([scene,country,title])=>({scene,country,title:[title],year:2000,synopsis:["Описание"]}));
  window.calls=[];
  const get=async key=>{
    window.calls.push(key);
    if(window.hold&&key==="/music/catalog")await new Promise(resolve=>window.release=resolve);
    if(window.fail&&key==="/music/preferences")throw new Error("Fixture error");
    return fixture[key];
  };
  window.edits=[];
  window.prefs=fixture["/feed/preferences"];
  const put=async(key,data)=>{window.edits.push({key,data});fixture[key]=data;return data};
  window.account=id=>startPersonal(id,get,films,put);
  window.snapshot=personalExport;
  window.trail=(enabled,days=7)=>{
    const events=[{area:"photos",type:"visit",at:Date.now()},{area:"photos",type:"visit",at:Date.now()-8*86400000},
      {area:"profile",type:"view",title:"private",at:Date.now()}];
    localStorage.setItem("sn.activity.v2.1",JSON.stringify({enabled,events,days}));
    window.dispatchEvent(new Event("sn:activity-changed"));
  };
  window.account(1);
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
  try{
    for(const width of [320,1100]){
      const page=await browser.newPage({viewport:{width,height:850},colorScheme:width===320?"light":"dark",serviceWorkers:"block"});
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      page.setDefaultTimeout(4000);
      await page.route("**/*",r=>{
        const u=new URL(r.request().url());
        if(u.origin!==base){errors.push(u.origin);return r.abort()}
        if(u.pathname==="/")return r.fulfill({body:view,contentType:"text/html"});
        if(["/static/app/personal-center.js","/static/personal-center.css","/static/entry.css"].includes(u.pathname))
          return r.fulfill({path:path.join(root,u.pathname.slice(7))});
        return r.abort();
      });
      await page.goto(base);
      await page.evaluate(boot);
      const host=page.locator("sn-personal"),cards=host.locator(".pc-card");
      const button=(name,parent=host)=>parent.getByRole("button",{name,exact:true});
      const click=async(name,parent)=>button(name,parent).click();
      const text=()=>host.innerText();
      const fits=async()=>assert(await host.evaluate(n=>document.documentElement.scrollWidth<=innerWidth+1&&[n,...n.querySelectorAll(".pc-card,.pc-nav,.pc-box,.pc-panel")].every(a=>a.scrollWidth<=a.clientWidth+1)));
      const snapshot=()=>page.evaluate(()=>window.snapshot());
      assert.equal(await snapshot(),null);
      assert.equal(await button("Включить персонализацию").count(),0);
      await page.evaluate(()=>window.trail(true));
      await click("Включить персонализацию");
      assert.equal((await snapshot()).ai,false);
      assert(!(await text()).includes("Открытий"));
      await host.getByRole("checkbox",{name:/Учитывать посещения/}).check();
      assert.match(await text(),/Открытий · 1/);
      const theme=k=>host.locator('[data-pc="'+k+'"] select');
      await theme("nature").selectOption("more");
      await theme("photo").selectOption("skip");
      await fits();
      await click("Кино");
      assert.match(await cards.first().innerText(),/Лес/);
      await click("Подходит",cards.first());
      await host.getByRole("checkbox",{name:/локальному ИИ/}).check();
      const sea=cards.filter({hasText:"Море"});
      await sea.locator("summary").click();
      assert.match(await sea.innerText(),/Локальная модель повысила/);
      await host.getByRole("checkbox",{name:/локальному ИИ/}).uncheck();
      assert(!(await sea.textContent()).includes("Локальная модель"));
      await host.getByRole("combobox").selectOption("us");
      assert.equal(await cards.count(),1);
      assert.equal(await cards.locator("a").getAttribute("href"),"/videos?cinema=1&country=us");
      assert.deepEqual(await page.evaluate(()=>window.calls),[]);
      await click("Лента");
      await cards.first().waitFor();
      assert.equal(await cards.count(),1);
      assert.equal(await cards.locator("img").count(),0);
      await cards.first().locator("summary").click();
      assert.match(await text(),/выбрана тема #музыка/);
      await click("Интересы");
      const preview="Посмотреть изменения основной ленты",apply="Подтвердить и применить к основной ленте";
      await click(preview);
      await button(apply).waitFor();
      assert.deepEqual(await page.evaluate(()=>window.edits),[]);
      await click("Отмена");
      await click(preview);
      await button(apply).waitFor();
      await page.evaluate(()=>window.prefs.hidden_authors.push(7));
      await click(apply);
      assert.deepEqual(await page.evaluate(()=>window.edits),[]);
      assert.match(await text(),/Настройки изменились/);
      await click(apply);
      assert.deepEqual(await page.evaluate(()=>window.edits),[{key:"/feed/preferences",data:{
        topics:["музыка","природа"],hidden_topics:["спорт","фото"],hidden_words:["скрыто"],hidden_authors:[7]
      }}]);
      await theme("photo").selectOption("auto");
      await click("Лента");
      await host.getByRole("combobox").selectOption("fresh");
      await cards.first().waitFor();
      assert.equal(await cards.count(),1); // account exclusion survives local reset
      assert.match(await cards.first().innerText(),/#музыка/);
      await fits();
      await page.evaluate(()=>window.fail=true);
      await click("Музыка");
      await button("Повторить загрузку").waitFor();
      assert.equal(await cards.count(),0);
      await page.evaluate(()=>window.fail=false);
      await click("Повторить загрузку");
      await cards.first().waitFor();
      assert.equal(await cards.count(),3);
      assert.equal(await cards.filter({hasText:"Скрытая"}).count(),0);
      assert.match(await cards.first().innerText(),/Обычная/);
      await host.getByRole("combobox").selectOption("Джаз");
      assert.equal(await cards.count(),1);
      await click("Не подходит",cards.first());
      assert.equal(await cards.count(),0);
      await click("Качество");
      assert.match(await text(),/Музыка · 0% \(0 из 1\)/);
      assert.match(await text(),/Кино · 100% \(1 из 1\)/);
      await host.locator("summary").click();
      await fits();
      await button("Снять оценку").first().click();
      assert.equal((await snapshot()).votes.length,1);
      await click("Приватность");
      await click("Проверить приватность");
      await host.getByText(/Показ профиля в поиске отключён/).waitFor();
      assert.match(await text(),/Кто видит профиль — все/);
      assert(!JSON.stringify(await snapshot()).includes("private"));
      assert(!JSON.stringify(await snapshot()).includes("Лес"));
      await page.evaluate(()=>{
        const s=window.snapshot();s.votes[0].at-=8*86400000;s.choices[0].at-=8*86400000;s.extra="private";
        localStorage.setItem("sn.personal.v2.1",JSON.stringify(s));
      });
      assert.deepEqual((await snapshot()).votes,[]);
      assert.deepEqual((await snapshot()).choices,[]);
      assert.equal((await snapshot()).extra,undefined);
      await page.evaluate(()=>window.hold=true);
      await click("Музыка");
      await page.waitForFunction(()=>!!window.release);
      await page.evaluate(()=>{window.account(2);window.release()});
      assert.equal(await snapshot(),null);
      assert(!/Обычная|Джаз|видит профиль/.test(await text()));
      await page.evaluate(()=>window.account(null));
      assert.equal(await text(),"");
      await page.evaluate(()=>window.account(1));
      assert.equal(await host.getByRole("combobox").count(),0);
      await click("Показать рекомендации");
      assert.equal(await host.getByRole("combobox").count(),12);
      await page.evaluate(()=>window.dispatchEvent(new Event("pagehide")));
      assert.equal(await host.getByRole("combobox").count(),0);
      await click("Отключить персонализацию");
      assert.equal(await snapshot(),null);
      await click("Включить персонализацию");
      await page.evaluate(()=>window.dispatchEvent(new Event("sn:activity-clear")));
      assert.equal(await snapshot(),null);
      await click("Включить персонализацию");
      await page.evaluate(()=>window.trail(false));
      assert.equal(await snapshot(),null);
      assert.equal(await page.evaluate(()=>localStorage.getItem("sn.personal.v2.1")),null);
      await fits();
      assert.deepEqual(errors,[]);
      console.log("PASS",width,"personal recommendations, privacy, local model, feedback, consent, retention, owner isolation");
      await page.close();
    }
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
