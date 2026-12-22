// Regression tests against local ES modules and embedded translations. No live data.
const { chromium } = require("playwright");
const assert = require("node:assert/strict"), path = require("node:path"), fs=require("node:fs");
const root=path.resolve(__dirname,"../static");
const shell=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/entry.css">
<main class="content" style="width:min(100%,870px);margin:auto"></main>
<script type="module">
 import {h,render} from '/vendor/preact/index.js';
 import {setMe} from '/app/session.js';
 import {loadLocale} from '/app/i18n.js';
 import {SettingsHub} from '/app/settingshub.js';
 import {YearInMusic} from '/app/musicdiscovery.js';
 setMe({id:1,username:'demo',email:'demo@example.invalid'});
 loadLocale();
 render(location.pathname==='/settings'?h(SettingsHub):h('section',{class:'music-page'},h(YearInMusic)),document.querySelector('main'));
</script>`;
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 const page=await browser.newPage({viewport:{width:360,height:800}});
 const errors=[],writes=[];
 let offline=false,yearFail=false;
 page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
 page.setDefaultTimeout(6000);
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url()),p=u.pathname;
  if(u.origin!=='http://localhost')return r.abort();
  if(r.request().method()!=='GET')writes.push(p);
  if(p==='/settings'||p==='/music')return r.fulfill({body:shell,contentType:'text/html'});
  if(p.includes('/localization/')){
   const locale=p.split('/').pop();
   if(offline)return r.fulfill({status:503});
   if(locale==='en')await new Promise(resolve=>setTimeout(resolve,180));
   return r.fulfill({json:{locale,strings:locale==='en'?{'settings.menu':'Navigation menu'}:{}}});
  }
  if(p.endsWith('audience-consent'))return r.fulfill({json:{enabled:false}});
  if(p.endsWith('/music/year')){
   if(yearFail){yearFail=false;return r.fulfill({status:503})}
   const year=Number(u.searchParams.get('year'));
   if(year!==new Date().getUTCFullYear())return r.fulfill({json:{year,days:0,tracks:0,top_tracks:[],top_artists:[]}});
   const tracks=['Город у моря','Звёздный дождь','Солнечный ветер','Берег','Север','Без названия'.repeat(7),'Закат','Когда наступит утро','Ритм','Ночь'].map((title,i)=>({
    title,id:'demo-'+i,artist:['Линии','Маяк','Октябрь, Сентябрь, Август','Эхо','Перекрёсток'][i%5],days:[7,5,4,3,3,3,3,3,3,2][i]}));
   return r.fulfill({json:{year,days:8,tracks:18,top_tracks:tracks,top_artists:tracks.slice(0,5)}});
  }
  if(p.startsWith('/audio-covers/'))return r.fulfill({status:404});
  const file=path.resolve(root,'.'+p);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return r.fulfill({status:404});
  return r.fulfill({path:file,contentType:p.endsWith('.css')?'text/css':'text/javascript'});
 });
 const shot=async name=>{if(process.env.REVIEW_DIR)await page.screenshot({path:path.join(process.env.REVIEW_DIR,name+'.png'),fullPage:true})};
 const width=async n=>{await page.setViewportSize({width:n,height:800});await page.waitForTimeout(90);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+n)};
 try{
  await page.goto('http://localhost/settings?tab=general');
  const select=page.getByLabel('Язык / Language'),title=page.locator('h1').first();
  await select.selectOption('en');
  await page.getByText('Navigation menu',{exact:true}).waitFor();
  assert.equal(await title.textContent(),'Account and appearance');
  await page.getByText('Customize menu',{exact:true}).first().click();
  await page.locator('dialog[open]').getByText('Music',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await width(320);
  const russianLines=(await page.locator('body').innerText()).split('\n').filter(s=>/[А-Яа-яЁё]/.test(s));
  assert.deepEqual(russianLines,['Язык / Language','Русский']);
  await page.getByRole('button',{name:'Dark',exact:true}).click();
  await select.selectOption('ru');await select.selectOption('en');await select.selectOption('ru');
  await page.waitForTimeout(350);
  assert.equal(await page.locator('html').getAttribute('lang'),'ru');
  assert.equal(await title.textContent(),'Аккаунт и внешний вид');
  await select.selectOption('en');offline=true;await page.reload();
  await page.getByText('Site menu',{exact:true}).waitFor();
  assert.equal(await select.inputValue(),'en');
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.equal(await page.evaluate(()=>localStorage.getItem('sn-theme')),'dark');
  await page.getByRole('button',{name:'Light',exact:true}).click();
  await select.selectOption('ru');
  await page.reload();await select.waitFor();assert.equal(await select.inputValue(),'ru');
  assert.equal(await title.textContent(),'Аккаунт и внешний вид');
  await page.goto('http://localhost/music');
  const year=page.getByLabel('Год прослушивания'),row=page.locator('.year-track');
  await row.first().waitFor();
  assert.equal(await row.count(),10);assert.equal(await page.locator('.year-artists li').count(),5);
  assert.equal(await page.locator('.year-goal.complete').count(),2);
  assert.deepEqual(await page.locator('progress').evaluateAll(ns=>ns.map(n=>[n.value,n.max])),[[1,1],[7,7],[8,30],[18,100]]);
  assert.equal(await page.locator('.year-lead').getAttribute('href'),'/music?track=demo-0');
  await page.locator('.year-art img[hidden]').first().waitFor({state:'attached'});
  for(const n of [320,390,1024]){await width(n);await shot('year-'+n)}
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');await width(360);await shot('year-dark');
  await year.selectOption('2000');await page.getByText('За этот год пока нет прослушиваний.').waitFor();
  assert.equal(await row.count(),0);
  yearFail=true;await year.selectOption(String(new Date().getUTCFullYear()));
  await page.getByRole('button',{name:'Повторить'}).click();await row.first().waitFor();
  assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  console.log('PASS settings RU/EN, live strings, rapid toggles, persistence, offline fallback, theme, year, goals, covers, links, empty, retry, widths 320–1024');
 }catch(e){console.error((await page.locator('body').innerText()).slice(0,670));throw e}
 finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
