// Isolated browser checks: no production accounts, database or catalog changes.
// NODE_PATH=$(npm root -g) node web/e2e/appstore.mjs [screenshot-directory]
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const staticRoot=fileURLToPath(new URL('../static/',import.meta.url));
const screenshots=process.argv[2];
const common={owner_id:1,no_code:true,published:true,revision:1,editor:true,launch_url:'',blocks:[{kind:'text',text:'Содержимое тестового приложения'}]};
const apps=[
 {...common,id:101,editor:false,name:'Орбита',kind:'game',category:'Головоломки',description:'Головоломка о космосе и необычных маршрутах.'},
 {...common,id:102,name:'Заметки',kind:'miniapp',category:'Инструменты',description:'Собирайте идеи и планы в одном месте.'},
 {...common,id:103,name:'События клуба',kind:'plugin',category:'Мероприятия',description:'Объявления и встречи вашего сообщества.'},
 {...common,id:104,owner_id:2,editor:false,name:'Внешний сервис',kind:'miniapp',category:'Инструменты',description:'Проверка запуска',no_code:false,launch_url:'https://example.com/test-app'},
];
let failOnce=true,pluginAdded=false;
const requests=[];
const boot=`import {h,render} from '/static/vendor/preact/index.js';
import {ServicesPage} from '/static/app/services.js';
import {AppLaunch,AppDirectory} from '/static/app/appdirectory.js';
import {usePath} from '/static/app/router.js';
import {setMe} from '/static/app/session.js';
setMe({id:1,username:'test',first_name:'Тест',role:'user'});
function App(){const p=usePath().split('?')[0];return p.startsWith('/mini-apps/')?h(AppLaunch,{id:Number(p.split('/')[2]),key:p}):p.startsWith('/developers')?h(AppDirectory,{onCreate:()=>{}}):h(ServicesPage,{slug:p.startsWith('/services/')?p.split('/')[2]:undefined,key:p})}
render(h(App),document.getElementById('app'));`;
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  const json=(data,code=200)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
  if(u.pathname==='/boot.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(boot)}
  if(u.pathname==='/api/v1/app-directory/categories')return json({miniapp:['Инструменты','Общение'],game:['Головоломки'],plugin:['Мероприятия']});
  if(u.pathname==='/api/v1/app-directory'){
   requests.push(u.search);
   const q=(u.searchParams.get('q')||'').toLowerCase();
   if(q==='ошибка'&&failOnce){failOnce=false;return json({error:{code:'unavailable',message:'Unavailable'}},503)}
   if(q==='медленно')await new Promise(r=>setTimeout(r,700));
   return json({items:apps.filter(a=>(!u.searchParams.get('kind')||a.kind===u.searchParams.get('kind'))&&(!u.searchParams.get('category')||a.category===u.searchParams.get('category'))&&(!q||q==='ошибка'||(a.name+' '+a.description).toLowerCase().includes(q)))});
  }
  if(/^\/api\/v1\/app-directory\/\d+$/.test(u.pathname))return json(apps.find(a=>a.id===Number(u.pathname.split('/').at(-1))));
  if(u.pathname.endsWith('/editors'))return json({items:[]});
  if(u.pathname==='/api/v1/communities')return json({items:[{id:1,name:'Тестовое сообщество',my_role:'owner'}]});
  if(u.pathname==='/api/v1/communities/1/apps'&&req.method==='POST'){pluginAdded=true;return json({ok:true})}
  if(u.pathname.startsWith('/api/'))return json({items:[]});
  if(u.pathname.startsWith('/static/')){
   const f=path.resolve(staticRoot,decodeURIComponent(u.pathname.slice(8)));
   if(!f.startsWith(staticRoot)) {res.writeHead(403);return res.end()}
   const data=await readFile(f);res.writeHead(200,{'Content-Type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'application/octet-stream'});return res.end(data);
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
  res.end('<!doctype html><html lang="ru" data-theme="light"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><style>body{padding:30px 18px}#app{max-width:960px;margin:auto}@media(max-width:600px){body{padding:12px 8px}}</style><div id="app"></div><script type="module" src="/boot.js"></script></html>');
 }catch(e){res.writeHead(500);res.end(String(e))}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true});
const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1100}});
 page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base+'/services');
 await page.getByRole('heading',{name:'Маленькие приложения. Большие возможности.'}).waitFor();
 await page.getByRole('heading',{name:'Открывайте новые приложения'}).waitFor();
 if(screenshots){await mkdir(screenshots,{recursive:true});await page.screenshot({path:path.join(screenshots,'store-desktop.png'),fullPage:true})}
 await page.getByRole('button',{name:'В избранное: Музыка',exact:true}).click();
 await page.getByRole('button',{name:'Избранное',exact:true}).click();
 await page.getByRole('heading',{name:'Музыка',exact:true}).waitFor();
 assert.equal(await page.locator('.store-card').count(),1);
 await page.reload();await page.getByRole('heading',{name:'Музыка',exact:true}).waitFor();
 await page.getByRole('button',{name:'Убрать из избранного: Музыка',exact:true}).click();
 await page.getByRole('heading',{name:'Соберите свою коллекцию'}).waitFor();
 await page.getByRole('button',{name:'Игры',exact:true}).click();
 await page.getByRole('heading',{name:'Орбита',exact:true}).waitFor();
 const fleetLink=page.locator('a[href="/static/games/fleet/index.html"]');
 await fleetLink.waitFor();
 assert.equal(await page.locator('.store-card').count(),3);
 assert.equal(await page.locator('a[href="/static/games/index.html"]').count(),1);
 await page.getByRole('button',{name:'В избранное: Ледовый рейд'}).click();
 await page.getByRole('button',{name:'Избранное',exact:true}).click();
 await page.reload();await fleetLink.waitFor();
 assert.equal(await page.locator('.store-card').count(),1);
 await page.getByRole('button',{name:'Убрать из избранного: Ледовый рейд'}).click();
 await page.getByRole('button',{name:'Игры',exact:true}).click();
 await page.getByRole('button',{name:'Стратегии',exact:true}).click();
 await fleetLink.waitFor();
 await page.getByRole('button',{name:'Головоломки',exact:true}).click();
 assert.match(page.url(),/category=/);
 assert.equal(await fleetLink.count(),0);
 await page.locator('.store-card-link[href="/mini-apps/101"]').click();
 await page.getByRole('heading',{name:'Об этом приложении',exact:true}).waitFor();
 await page.getByRole('link',{name:'Управление приложением',exact:true}).waitFor();
 await page.getByText('Содержимое тестового приложения',{exact:true}).waitFor();
 if(screenshots)await page.screenshot({path:path.join(screenshots,'app-detail.png'),fullPage:true});
 await page.goBack();await page.getByRole('heading',{name:'Орбита',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Игры',exact:true}).getAttribute('aria-pressed'),'true');
 await page.goto(base+'/services');
 await page.getByLabel('Поиск приложений',{exact:true}).fill('музыка');
 await page.waitForURL(/q=/);await page.getByRole('heading',{name:'Музыка',exact:true}).waitFor();
 assert.equal(await page.locator('.store-card').count(),1);
 await page.locator('.store-card-link').click();
 await page.getByRole('link',{name:'Открыть сервис',exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Открыть сервис',exact:true}).getAttribute('href'),'/music');
 await page.getByRole('link',{name:'Открыть сервис',exact:true}).click();
 await page.goto(base+'/services');await page.getByRole('heading',{name:'Недавно открывали'}).waitFor();
 await page.getByLabel('Поиск приложений',{exact:true}).fill('несуществующее');
 await page.getByRole('heading',{name:'Пока ничего не найдено'}).waitFor();
 await page.getByRole('button',{name:'Очистить поиск',exact:true}).click();
 await page.getByRole('heading',{name:'Маленькие приложения. Большие возможности.'}).waitFor();
 await page.getByLabel('Поиск приложений',{exact:true}).fill('ошибка');
 await page.getByRole('button',{name:'Повторить загрузку каталога'}).click();
 await page.getByRole('heading',{name:'Заметки',exact:true}).waitFor();
 await page.getByLabel('Поиск приложений',{exact:true}).fill('медленно');
 await page.waitForURL(/q=/);await page.waitForTimeout(300);
 await page.getByLabel('Поиск приложений',{exact:true}).fill('Орбита');
 await page.getByRole('heading',{name:'Орбита',exact:true}).waitFor();
 await page.waitForTimeout(750);assert.equal(await page.locator('.store-card').count(),1);
 await page.goto(base+'/mini-apps/103');
 await page.getByLabel('Сообщество',{exact:true}).selectOption('1');
 await page.getByRole('button',{name:'Добавить плагин',exact:true}).click();
 await page.getByText('Плагин добавлен',{exact:true}).waitFor();assert.equal(pluginAdded,true);
 await page.goto(base+'/mini-apps/104');
 await page.route('https://example.com/**',route=>route.fulfill({body:'<p>External application</p>',contentType:'text/html'}));
 await page.getByRole('button',{name:'Открыть внутри socialnet',exact:true}).click();
 assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-forms');
 await page.getByRole('button',{name:'Закрыть приложение',exact:true}).click();assert.equal(await page.locator('iframe').count(),0);
 await page.goto(base+'/developers?tab=apps');
 await page.getByRole('button',{name:'Настроить',exact:true}).first().click();
 await page.getByLabel('Описание',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Сохранить карточку',exact:true}).waitFor();
 for(const width of [390,320]){
  await page.setViewportSize({width,height:900});await page.goto(base+'/services');
  await page.getByRole('heading',{name:'Маленькие приложения. Большие возможности.'}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Store overflow at ${width}`);
  if(screenshots&&width===390)await page.screenshot({path:path.join(screenshots,'store-mobile.png'),fullPage:true});
  await page.goto(base+'/mini-apps/101');await page.getByRole('heading',{name:'Об этом приложении',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`Detail overflow at ${width}`);
 }
 await page.goto(base+'/services');await page.evaluate(()=>document.documentElement.dataset.theme='dark');
 await page.getByRole('heading',{name:'Маленькие приложения. Большие возможности.'}).waitFor();
 if(screenshots)await page.screenshot({path:path.join(screenshots,'store-dark.png'),fullPage:true});
 assert.deepEqual(errors,[]);
 assert.ok(requests.some(q=>q.includes('kind=game')));
 console.log('PASS: search, server filters, categories, history navigation, favorites persistence, empty/error/retry states, stale-request isolation, service detail, app detail, editor, plugin action, iframe sandbox, mobile 320/390px and dark theme.');
}catch(error){console.error('Catalog requests:',requests);throw error}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
