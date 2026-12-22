// Real UI and browser with local fixture APIs. No real accounts or model downloads.
const fs=require("node:fs"), path=require("node:path"), assert=require("node:assert/strict");
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||"playwright");
const root=path.resolve(__dirname,"../static");
const photo=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64");
const user={id:1,first_name:"Я",last_name:"",username:"demo"};
const track={id:"00000000-0000-4000-8000-000000000001",title:"Море",artist:"Север",url:"/track.mp3"};
const media="00000000-0000-4000-8000-000000000002";
const base={id:10,photo:{url:"/sample.png"},caption:"Куда?",created_at:new Date().toISOString()};
const group={author:{...user,id:2,first_name:"Тест",username:"viewer"},stories:[
 {...base,options:["Север","Юг"],tallies:[2,1],music:track},{...base,id:11,caption:"Фото"}]};
const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/entry.css"><main></main><script type="module">
import {h, render} from "/vendor/preact/index.js";
import {Stories} from "/app/stories.js";
import {VideoTranscript} from "/app/videotranscript.js";
import {setMe} from "/app/session.js";
setMe(${JSON.stringify(user)});
const main=document.querySelector('main');
if(location.pathname==="/video"){
 window.calls=0;window.released=0;
 Object.defineProperty(window,"Translator",{value:{create:async()=>({
   translate:async s=>{window.calls++;return s==="Hello"?"Привет":"Мир"},
   destroy:()=>window.released++
 })}});
 render(h(VideoTranscript,{cues:[{from:1,text:"Hello"},{from:2,text:"World"},{from:4,text:"Hello"}],duration:String,seek:t=>window.jump=t}),main);
}else render(h(Stories,{}),main);
</script></html>`;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try {
  const page=await browser.newPage({viewport:{width:360,height:780},locale:"ru-RU"});
  page.setDefaultTimeout(6500);
  const errors=[],votes=[];let published,uploads=0,catalog=0,streams=0;
  page.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await page.route("**/*",r=>{
    const req=r.request(), u=new URL(req.url()), p=u.pathname;
    if(u.hostname!=="local.test")return r.abort();
    if(p==="/"||p==="/video")return r.fulfill({contentType:"text/html",body:html});
    if(p==="/sample.png")return r.fulfill({contentType:"image/png",body:photo});
    if(p==="/track.mp3"){streams++;return r.abort()}
    const json=(json,status=200)=>r.fulfill({json,status});
    if(p.startsWith("/api/v1/")){
      if(p.endsWith("/stories/feed"))return json({items:[group]});
      if(p.endsWith("/music/catalog")){catalog++;return json({items:[track]})}
      if(p.endsWith("/media")){uploads++;return json({id:media},201)}
      if(p.endsWith("/stories")){published=req.postDataJSON();return json({id:12},201)}
      if(p.endsWith("/vote")){
        const {choice}=req.postDataJSON(); votes.push(choice);
        return json({choice,tallies:choice===1?[3,1]:[2,2]});
      }
      return json({items:[]});
    }
    const file=path.resolve(root,"."+p);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return r.abort();
    return r.fulfill({path:file});
  });
  const button=name=>page.getByRole("button",{name,exact:true});
  await page.goto("https://local.test/");
  await page.locator(".story-card:not(.story-create)").click();
  const vote=page.locator(".story-extras button");
  await vote.first().click(); await page.locator('.story-extras button[aria-pressed=true]').waitFor();
  await vote.last().click();await page.locator('.story-extras button:last-of-type[aria-pressed=true]').waitFor();
  assert.deepEqual(votes,[1,2]);
  assert.equal(await page.locator(".story-extras audio").getAttribute("preload"),"none");
  assert.equal(streams,0);
  assert.equal(await page.locator(".story-extras").evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
  await button("Следующая история").click();await page.locator(".story-extras").waitFor({state:"detached"});
  await button("Предыдущая история").click();await page.locator('.story-extras button:last-of-type[aria-pressed=true]').waitFor();
  await button("Закрыть историю").click();
  await page.locator(".story-create").click();
  assert.equal(catalog,0);
  await button("Добавить музыку").click();
  await page.getByLabel("Музыка к фото").selectOption(track.id);
  await page.getByLabel("Активность").selectOption("Опрос");
  await page.getByLabel("Варианты через").fill("Север | север");
  await page.getByLabel("Вопрос",{exact:true}).fill("Куда?");
  await page.getByLabel("Фото для истории").setInputFiles({name:"test.png",mimeType:"image/png",buffer:photo});
  await button("Опубликовать историю").click();
  await page.getByText("Варианты должны отличаться",{exact:false}).first().waitFor();
  assert.equal(uploads,0);
  await page.getByLabel("Варианты через").fill("Север | Юг");
  await button("Опубликовать историю").click();await page.locator(".story-dialog").waitFor({state:"detached"});
  assert.deepEqual(published,{caption:"Куда?",options:["Север","Юг"],photo_id:media,music_id:track.id});
  assert.equal(uploads,1);
  await page.goto("https://local.test/video");
  await button("Перевести на русский").click();
  await page.locator(".sn-line").last().getByText("Привет").click();
  assert.deepEqual(await page.evaluate(()=>[window.calls,window.released,window.jump]),[2,1,4]);
  await button("Показать оригинал").click();await page.getByText("World",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS story poll, edit vote, back, lazy music, invalid choices before upload, publish, translated cue replay and cleanup (mock Translator)");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
