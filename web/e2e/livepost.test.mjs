// Real PostView + Composer in Chromium; API responses stay local to this fixture.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../static');
const fixed=Date.parse('2026-12-07T15:00:00Z');
let state='scheduled',starts=fixed+2*86400000+17*3600000+28*60000+41000,reminded=false,denied=false,failReminder=false,failPreview=false;
let reminders=0,previews=0,submitted=null;
const title='Большая встреча сообщества';
const stream=()=>({id:42,title,starts_at:new Date(starts).toISOString(),status:state,recording_id:state==='ended'?'recording':null});
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');
  function json(body,status=200){res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));}
  if(url.pathname==='/api/v1/live/42/preview'){
    previews++;
    return denied?json({error:{message:'stream not found'}},404):failPreview?json({error:{message:'Временно недоступно'}},503):json({stream:stream(),reminded,server_time:new Date(fixed).toISOString()});
  }
  if(url.pathname==='/api/v1/live/42/action'){
    reminders++;
    if(failReminder)return json({error:{message:'Не удалось включить напоминание'}},503);
    reminded=true;return json({ok:true});
  }
  if(url.pathname==='/api/v1/live')return json({items:[stream()]});
  if(url.pathname==='/api/v1/posts'&&req.method==='POST'){
    let body='';for await(const part of req)body+=part;
    submitted=JSON.parse(body);return json({id:11,...submitted},201);
  }
  if(url.pathname.startsWith('/api/'))return json({items:[],revision:0});
  if(url.pathname.startsWith('/static/')){
    const file=path.resolve(root,decodeURIComponent(url.pathname.slice(8)));
    if(!file.startsWith(root+path.sep)){res.writeHead(403);return res.end();}
    try{res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'image/svg+xml'});res.end(await readFile(file));}
    catch{res.writeHead(404);res.end();}return;
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end(`<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/feed-design.css"><link rel="stylesheet" href="/static/live-post.css"><style>body{padding:24px 12px}#root{max-width:700px;margin:auto}*{box-sizing:border-box}</style><main id="root"></main><script type="module">
  import {h,render} from '/static/vendor/preact/index.js';
  import {PostView,Composer} from '/static/app/posts.js';
  import {setMe} from '/static/app/session.js';
  setMe({id:2,first_name:'Читатель',last_name:'',username:'reader'});
  const item={id:11,author:{id:1,username:'host',first_name:'Команда',last_name:'SocialNet'},community:{id:7,slug:'club',name:'Сообщество SocialNet'},text:'Встречаемся в прямом эфире! Обсудим новости и ответим на ваши вопросы.\\n'+location.origin+'/live/42',photos:[],tracks:[],videos:[],documents:[],routes:[],poll:null,audience:'everyone',bookmarked:false,likes_count:12,comments_count:0,my_reaction:null,reactions:{},created_at:'2026-12-07T12:00:00Z'};
  window.show=(composer=false)=>render(composer?h(Composer,{communityId:7,onPosted:()=>{window.posted=true}}):h(PostView,{initial:item}),document.querySelector('#root'));
  window.show(new URLSearchParams(location.search).has('compose'));
  </script></html>`);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL||undefined});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1000,height:1000}});
  page.on('pageerror',error=>errors.push(String(error)));
  await page.clock.install({time:fixed});
  await page.goto(base);
  const card=page.getByRole('region',{name:'Анонс трансляции'});
  await card.getByRole('timer').waitFor();
  const values=await card.locator('.live-post-countdown strong').allTextContents();
  assert.deepEqual(values,['02','17','28','41']);
  const logic=await page.evaluate(async()=>{
    const {livePostId,countdownParts}=await import('/static/app/livepost.js');const o=location.origin;
    return {ids:[livePostId('Эфир '+o+'/live/42',o),livePostId('/live/42',o),livePostId('https://evil.example/live/42',o),livePostId(o+'/live/42abc',o),livePostId(o+'/live/9007199254740993',o)],past:countdownParts('2020-01-01',Date.now()),bad:countdownParts('broken',Date.now())};
  });
  assert.deepEqual(logic,{ids:[42,42,null,null,null],past:[0,0,0,0],bad:null});
  const screenshots=process.env.SCREENSHOT_DIR;
  if(screenshots){await mkdir(screenshots,{recursive:true});await page.screenshot({path:path.join(screenshots,'live-post-desktop.png'),fullPage:true});}
  await page.clock.runFor(2000);assert.equal(await card.locator('.live-post-countdown strong').last().innerText(),'39');
  failReminder=true;
  await card.getByRole('button',{name:'Напомнить',exact:true}).click();
  await card.getByText('Не удалось включить напоминание',{exact:true}).waitFor();
  assert.equal(await card.getByRole('button',{name:'Напомнить',exact:true}).isEnabled(),true);
  failReminder=false;await card.getByRole('button',{name:'Напомнить',exact:true}).click();
  await card.getByRole('button',{name:'Напоминание включено',exact:true}).waitFor();assert.equal(reminders,2);
  starts=fixed-1000;await page.reload();await card.getByText('Ожидаем начала трансляции',{exact:true}).waitFor();
  assert.equal(await card.getByRole('timer').count(),0);assert.equal(await card.getByText('Смотреть эфир',{exact:true}).count(),0);
  state='live';await page.clock.runFor(16000);await card.getByRole('link',{name:'Смотреть эфир'}).waitFor();
  assert.equal(await card.getByRole('link',{name:'Смотреть эфир'}).getAttribute('href'),'/live/42');
  state='ended';await page.clock.runFor(16000);await card.getByRole('link',{name:'Открыть запись'}).waitFor();
  denied=true;await page.clock.runFor(16000);await card.getByText('Трансляция недоступна',{exact:true}).waitFor();
  assert.equal(await card.getByText(title,{exact:true}).count(),0,'revoked access must clear cached title');
  denied=false;failPreview=true;await page.reload();await card.getByText('Не удалось загрузить анонс',{exact:true}).waitFor();
  failPreview=false;state='scheduled';starts=fixed+3600000;
  await card.getByRole('button',{name:'Повторить загрузку'}).click();await card.getByRole('timer').waitFor();
  await page.setViewportSize({width:360,height:820});
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'mobile horizontal overflow');
  if(screenshots)await page.screenshot({path:path.join(screenshots,'live-post-mobile.png'),fullPage:true});
  await page.goto(base+'?compose');await page.getByRole('button',{name:'Прикрепить трансляцию'}).click();
  await page.getByRole('button',{name:new RegExp(title)}).click();await page.getByRole('timer').waitFor();
  await page.getByRole('button',{name:'Опубликовать',exact:true}).click();await page.waitForFunction(()=>window.posted);
  assert.equal(submitted.community_id,7);assert.equal(submitted.text,base+'/live/42');
  assert.ok(previews>5);assert.deepEqual(errors,[]);
  console.log('PASS: post embed, local-link validation, countdown ticks, waiting/live/ended, revoked access, error/retry, reminder failure/success, mobile layout and community composer publication.');
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
