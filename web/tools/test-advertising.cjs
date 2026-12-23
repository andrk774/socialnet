// Isolated UI contract tests. No production API, ad delivery or real spending.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const api=`window.calls=[];window.campaigns=[];
export async function get(p){return p.includes('settings')?{enabled:true,cpm_kopecks:10000,mode:'test'}:{items:window.campaigns}}
export async function put(p,b){window.calls.push({path:p,body:b})}
export async function post(p,b){window.calls.push({path:p,body:b});if(p==='/ads/serve')return new URLSearchParams(location.search).has('off')?null:{token:'opaque-test-token',title:'<img src=x onerror=window.injected=true>',body:'Sample offer',target_url:'https://example.com',advertiser:'Test business'};
if(p==='/ads/campaigns'){window.campaigns=[{...b,id:1,owner_id:99,status:'draft',impressions:0,clicks:0,cpm_kopecks:0,spent_milli_kopecks:0,review_note:''}];return{id:1}}
if(p.endsWith('/action')){window.campaigns[0].status='pending'}return null}`;
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles.css"><main style="max-width:1100px;margin:auto;padding:12px"><div id="app"></div></main><script type="module">import{h,render}from'/vendor/preact/index.js';import{AdvertisingPage,AdvertisementSlot}from'/app/advertising.js';let q=new URLSearchParams(location.search);render(q.has('feed')?h(AdvertisementSlot):h(AdvertisingPage,{staff:q.has('staff')}),document.getElementById('app'));</script>`;
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}
 const mocks={'/app/api.js':api,'/app/session.js':`export function useMe(){return{id:1,role:'admin'}}`,'/app/ui.js':`import{h}from'../vendor/preact/index.js';export function ErrorLine({error}){return error?h('p',{role:'alert'},String(error)):null}export function Loading(){return h('p',null,'Loading')}`};
 if(mocks[p]){res.setHeader('Content-Type','application/javascript');return res.end(mocks[p])}
 const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
 res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'application/javascript');fs.createReadStream(file).pipe(res);
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:process.env.PLAYWRIGHT_CHANNEL||undefined})});try{
 const page=await browser.newPage({viewport:{width:390,height:844}}),base='http://127.0.0.1:'+server.address().port;
 await page.goto(base);await page.getByText('Здесь появятся кампании').waitFor();await page.locator('summary').click();
 await page.getByLabel('Заголовок',{exact:true}).fill('Test campaign');await page.getByLabel('Текст объявления').fill('A real form, no automatic publication');await page.getByLabel('Рекламодатель',{exact:true}).fill('Test business');await page.getByLabel('HTTPS-ссылка').fill('https://example.com/offer');await page.getByLabel('Тестовый бюджет, ₽').fill('12.34');await page.getByRole('button',{name:'Сохранить черновик'}).click();
 await page.locator('.ads-campaign').waitFor();assert.equal(await page.evaluate(()=>calls.find(c=>c.path==='/ads/campaigns').body.budget_kopecks),1234);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'На модерацию'}).click();await page.getByText('На модерации',{exact:true}).waitFor();
 await page.goto(base+'/?staff');await page.getByRole('button',{name:'Сохранить тариф'}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByLabel('Тестовый CPM, ₽').fill('50');await page.getByRole('button',{name:'Сохранить тариф'}).click();await page.waitForFunction(()=>calls.some(c=>c.path==='/admin/ads/settings'));assert.equal(await page.evaluate(()=>calls.at(-1).body.cpm_kopecks),5000);
 await page.goto(base+'/?feed&off');await page.waitForTimeout(150);assert.equal(await page.locator('.ads-feed-card').count(),0);
 await page.goto(base+'/?feed');await page.locator('.ads-feed-card').waitFor();assert.equal(await page.locator('.ads-feed-card img').count(),0);assert.equal(await page.evaluate(()=>window.injected),undefined);
 assert.equal(await page.evaluate(()=>calls.filter(c=>c.path==='/ads/events').length),0);await page.waitForTimeout(1400);assert.equal(await page.evaluate(()=>calls.filter(c=>c.body?.kind==='impression').length),1);
 await page.locator('.ads-feed-card a').evaluate(el=>{el.addEventListener('click',e=>e.preventDefault());el.click()});await page.waitForFunction(()=>calls.some(c=>c.body?.kind==='click'));
 await page.setViewportSize({width:1280,height:900});await page.goto(base);await page.getByText('Здесь появятся кампании').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 if(process.env.ADS_SCREENSHOT)await page.screenshot({path:process.env.ADS_SCREENSHOT,fullPage:true});
 console.log('PASS: sandbox form, exact budget conversion, moderation action, admin tariff, escaped ad, disabled slot, timed visible impression, click, 390/1280px. Synthetic API only.');
}finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
