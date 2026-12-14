// Real components against synthetic local data. No production rights are changed.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),out=process.env.QA_OUTPUT||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'social-admin-maps-'));
fs.mkdirSync(out,{recursive:true});
const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map(m=>m[0]).join('');
const catalogSource=fs.readFileSync(path.resolve(__dirname,'../../internal/store/staff_permissions.go'),'utf8').split('// These are named')[0];
const items=[...catalogSource.matchAll(/\{"([\w.]+)", "([^"]+)", "([^"]+)"\}/g)].map(m=>({key:m[1],label:m[2],group:m[3]}));
const templates={moderator:['reports.read','reports.resolve'],support:['support.read','support.reply'],translator:['localization.edit']};
let scanner={shared:true};
const writes=[];let config={enabled:true,osm_enabled:true,default_provider:'osm',tiles:'/tiles/osm/{z}/{x}/{y}',twogis_tiles:'/tiles/2gis/{z}/{x}/{y}',yandex_tiles:'/tiles/yandex/{z}/{x}/{y}',max_zoom:22,attribution:'Test map'};
const route={id:9,title:'Тестовый маршрут',detail:[[[55,40],[55.01,40.02]]],preview:[[55,40],[55.01,40.02]],bbox:[55,40,55.01,40.02],waypoints:[{lat:55.005,lon:40.01,name:'Точка'}],marks:[]};
const server=http.createServer(async(req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p.startsWith('/api/v1/')){
  let data={};
  if(req.method!=='GET'){let body='';for await(const chunk of req)body+=chunk;writes.push({path:p,body:JSON.parse(body)});data=writes.at(-1).body;if(p==='/api/v1/admin/antivirus'&&req.method==='PUT')data=scanner={...scanner,...data};}
  else if(p==='/api/v1/staff/permissions')data={items,templates};
  else if(p==='/api/v1/staff/users/8/permissions')data={user_id:8,permissions:[],revision:3};
  else if(p==='/api/v1/admin/communication-limits')data={call_speakers:4,call_viewers:8,peer_live_viewers:8,server_live_viewers:0};
  else if(p==='/api/v1/client-config')data={map:config};
  else if(p==='/api/v1/admin/maps')data={osm_enabled:true,twogis_enabled:false,twogis_key:'',yandex_enabled:false,yandex_key:'',default_provider:'osm'};
  else if(p==='/api/v1/admin/antivirus')data=scanner;
  else if(p==='/api/v1/admin/system'){res.writeHead(403,{'Content-Type':'application/json'});return res.end('{}');}
  else if(p==='/api/v1/admin/kubernetes')data={enabled:true,namespace:'mango',at:'2026-12-11T16:00:00Z',errors:[],truncated:false,deployments:[{name:'socialnet-api',desired:1,ready:0,updated:1}],pods:[{name:'api-pod',phase:'Running',reasons:[],ready:1,containers:1,restarts:0,node:'test-node'},{name:'failed-pod',phase:'Failed',reasons:['Error'],ready:0,containers:1,restarts:1,node:'test-node'},{name:'old-pod',phase:'Succeeded',reasons:['Completed'],ready:0,containers:1,restarts:0,node:'test-node'},{name:'evicted-pod',phase:'Failed',reasons:['Evicted','DiskPressure'],ready:0,containers:1,restarts:0,node:'test-node'}],events:[{type:'Warning',reason:'FailedScheduling',object:'Pod/pending',count:42,at:'2026-12-11T16:00:00Z'}]};
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));
 }
 if(p==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+sheets+'<style>#mount{max-width:1100px;margin:20px auto;padding:0 12px;min-width:0;box-sizing:border-box}</style><main id="mount"></main>');}
 if(p.startsWith('/tiles/')){res.setHeader('Content-Type','image/svg+xml');return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#dce7df"/></svg>');}
 const file=path.resolve(root,'.'+p.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});const errors=[],checks=[];
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
  async function mount(module,name,props={}){await page.goto(base+'/fixture');await page.evaluate(async({module,name,props})=>{const {h,render}=await import('/static/vendor/preact/index.js');const Component=(await import('/static/app/'+module+'.js'))[name];if(name==='SessionScreen')props.retry=()=>window.retried=true;render(h(Component,props),document.getElementById('mount'));},{module,name,props});}
  async function layouts(name){for(const theme of ['light','dark'])for(const width of [1440,390,320]){await page.setViewportSize({width,height:900});await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,name+' overflow '+width);await page.screenshot({path:path.join(out,`${name}-${width}-${theme}.png`),fullPage:true});}checks.push(name+' responsive light/dark');}
  await mount('staff','StaffAccessPanel');await page.getByLabel('ID сотрудника',{exact:true}).fill('8');await page.getByRole('button',{name:'Открыть полномочия',exact:true}).click();await page.locator('.staff-permission-grid').waitFor();
  assert.equal(await page.getByRole('checkbox').count(),items.length);await layouts('staff');
  await page.getByRole('button',{name:'Поддержка',exact:true}).click();assert.equal(await page.locator('input[type=checkbox]:checked').count(),2);
  assert.equal(await page.getByLabel('Служебный просмотр переписки',{exact:true}).isChecked(),false);
  assert.equal(writes.length,0);await page.getByLabel('Основание изменения',{exact:true}).fill('Проверка оформления прав');await page.getByRole('button',{name:'Сохранить полномочия',exact:true}).click();await page.getByText('Полномочия сохранены. Изменение записано в журнал.').waitFor();
  assert.deepEqual(writes[0].body.permissions,templates.support);assert.equal(writes[0].body.revision,3);checks.push('staff explicit save keeps revision and private opt-in');
  await mount('communicationlimits','CommunicationLimits');await page.getByRole('button',{name:'Сохранить лимиты',exact:true}).waitFor();assert.deepEqual(await page.locator('input').evaluateAll(es=>es.map(e=>e.value)),['4','8','8','0']);await layouts('call-limits');assert.equal(writes.length,1);
  await mount('session-screen','SessionScreen',{error:true});await layouts('session-retry');await page.getByRole('button',{name:'Повторить подключение',exact:true}).click();assert.equal(await page.evaluate(()=>window.retried),true);
  await mount('kubernetes','KubernetesPanel');
  await page.getByText('api-pod',{exact:true}).waitFor();
  assert(await page.getByText('failed-pod',{exact:true}).isVisible());
  assert.equal(await page.getByText('evicted-pod',{exact:true}).isVisible(),false);
  assert.equal(await page.locator('[role=status]').count(),0);
  await page.getByText('История подов · завершено 1 · вытеснено 1',{exact:true}).click();
  await page.getByText('Вытеснен с узла',{exact:true}).waitFor();
  await page.getByText('Завершён',{exact:true}).waitFor();
  assert.equal(await page.getByText(/SucceededCompleted|0 раз/).count(),0);
  await page.getByText(/Эти записи не показывают/).waitFor();
  await layouts('kubernetes');
  await page.route('**/admin/kubernetes',route=>route.fulfill({json:{
   enabled:true,namespace:'mango',at:new Date().toISOString(),errors:[],truncated:false,deployments:[],events:[],
   pods:[{name:'pending',phase:'Pending',reasons:['DiskPressure'],ready:0,containers:1,restarts:0,node:''}]
  }}));
  await page.getByText('Обновить статус',{exact:true}).click();
  await page.locator('p[role=status]').waitFor();
  assert.match(await page.locator('p[role=status]').innerText(),/DiskPressure/);
  assert.equal(await page.locator('details').count(),0);
  await page.unroute('**/admin/kubernetes');
  const link=page.locator('a[href*="/admin/antivirus"]');
  async function admin(tab,permissions,lang='ru'){
   await page.goto(base+'/fixture?tab='+tab);
   await page.evaluate(async({permissions,lang})=>{
    localStorage.setItem('sn-locale',lang);
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {setMe}=await import('/static/app/session.js');
    setMe({permissions});
    const {AdminPage}=await import('/static/app/admin.js');
    render(h(AdminPage,{}),document.getElementById('mount'));
   },{permissions,lang});
  }
  const permissions=['analytics.read','system.read','system.manage'];
  await admin('stats',permissions);
  assert.equal(await link.count(),0);
  await admin('system',['system.read']);
  assert.equal(await link.count(),0);
  await admin('system',permissions);
  await link.waitFor();
  assert.equal(await page.locator('#admin-panel a[href*="/admin/antivirus"]').count(),1);
  assert.equal(await link.innerText(),'Управление ClamAV');
  assert.equal(await link.getAttribute('href'),'https://id.mangoecosystem.ru/admin/mango-ecosystem/console/mango/admin/antivirus');
  assert.equal(await link.getAttribute('target'),'_blank');
  assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
  await page.locator('#admin-panel [role=alert]').waitFor();
  assert.equal(await page.locator('#admin-panel .loading').count(),0);
  await layouts('clamav');
  await admin('system',['system.manage'],'en');
  assert.equal(await link.innerText(),'Manage ClamAV');
  assert.equal(await page.locator('.system-monitor').count(),0);
  scanner={shared:false,disabled:false,target:'local:3310',targets:['local:3310','backup:3310'],timeout:45};
  await admin('system',permissions);
  const av=page.locator('section[aria-label=ClamAV]');
  await av.waitFor();
  assert.equal(await link.count(),0);
  await av.locator('select').selectOption('backup:3310');
  const save=av.getByRole('button',{name:'Проверить и сохранить'});
  await av.locator('input').fill('181');
  assert.ok(await save.isDisabled());
  await av.locator('input').fill('90');
  await av.getByRole('button',{name:'Проверить подключение'}).click();
  await av.getByText('ClamAV проверил тестовый файл.').waitFor();
  assert.equal(scanner.target,'local:3310');
  await save.click();
  await av.getByText('Проверка пройдена. Настройки сохранены.').waitFor();
  assert.equal(scanner.target,'backup:3310');
  assert.equal(scanner.timeout,90);
  await layouts('clamav-standalone');
  checks.push('standalone scanner, timeout bounds, separate check and save');
  await page.evaluate(()=>localStorage.removeItem('sn-locale'));
  checks.push('ClamAV only in System with management rights, disk pressure history separate');
  await mount('mapsadmin','MapsAdmin');await page.getByLabel('Яндекс Карты',{exact:true}).waitFor();await layouts('maps-admin');
  await page.setViewportSize({width:1280,height:900});await mount('routes','RouteMap',{route});await page.locator('img.leaflet-tile-loaded').first().waitFor();
  await page.evaluate(()=>window.originalPaths=[...document.querySelectorAll('.leaflet-overlay-pane path')]);const count=await page.locator('.leaflet-overlay-pane path').count();assert(count>=5);
  await page.getByRole('button',{name:'Яндекс Карты',exact:true}).click();await page.locator('.yandex-map-logo').waitFor();await page.waitForFunction(()=>[...document.querySelectorAll('img.leaflet-tile-loaded')].some(e=>e.src.includes('/tiles/yandex/')));
  assert.equal(await page.evaluate(()=>window.originalPaths.every(p=>p.isConnected)),true);assert.equal(await page.locator('.leaflet-overlay-pane path').count(),count);
  assert.equal(await page.locator('.yandex-map-logo').evaluate(e=>e.closest('a').href),'https://yandex.ru/maps/');await layouts('yandex-route');
  await page.getByRole('button',{name:'OpenStreetMap',exact:true}).click();await page.locator('.yandex-map-logo').waitFor({state:'detached'});assert.equal(await page.evaluate(()=>window.originalPaths.every(p=>p.isConnected)),true);
  checks.push('Yandex/OSM layer switch preserves route and markers');
  config={...config,default_provider:'yandex'};await mount('geopicker','GeoMap',{point:{lat:55,lon:40,name:'Тест'},radius:500,markers:[{lat:55.001,lon:40.001,name:'Точка'}]});await page.locator('.yandex-map-logo').waitFor();await page.waitForFunction(()=>document.querySelectorAll('.leaflet-overlay-pane path').length===3);checks.push('Yandex default geo picker with radius and markers');
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({checks,pageErrors:errors,synthetic:true,realYandexKey:false},null,2));console.log(JSON.stringify({checks,pageErrors:errors,synthetic:true}));
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
