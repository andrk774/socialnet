import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');const base=process.argv[2];const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||process.env.CHROME_PATH||undefined});const errors=[];
try{
 await mkdir('.qa/program-design',{recursive:true});
 const a=await browser.newPage(),b=await browser.newPage();for(const [p,user] of [[a,'alice'],[b,'bob']]){p.on('pageerror',e=>errors.push(String(e)));await p.goto(base);await p.evaluate(async user=>{const api=await import('/static/app/api.js');await api.login(user+'@example.com','password-'+user)},user)}
 for(const kind of ['testers','crowd']){
 await a.setViewportSize({width:1440,height:1000});
  await a.goto(base+'/developers?tab='+kind);await a.getByRole('button',{name:kind==='testers'?'Создать тестирование':'Создать задание',exact:true}).click();await a.getByLabel('Название',{exact:true}).fill('Test '+kind);await a.getByLabel(kind==='testers'?'Что и как тестировать':'Инструкция и критерии приёмки',{exact:true}).fill('Please follow instructions');if(kind==='testers')await a.getByLabel('Версия сборки',{exact:true}).fill('1.0');await a.getByRole('button',{name:'Опубликовать',exact:true}).click();await a.getByRole('button',{name:'Закрыть приём',exact:true}).waitFor();await a.screenshot({path:'.qa/program-design/'+kind+'-desktop.png',fullPage:true});
  await b.goto(base+'/developers?tab='+kind);await b.getByRole('button',{name:'Открыть',exact:true}).click();for(const label of kind==='testers'?['Краткое описание ошибки','Шаги воспроизведения','Ожидаемый результат','Фактический результат','Устройство и браузер','Версия сборки']:['Ваш ответ'])await b.getByLabel(label,{exact:true}).fill('Test answer');await b.getByRole('button',{name:'Отправить на проверку',exact:true}).click();await b.getByRole('status').filter({hasText:'Ответ отправлен'}).waitFor();
  await a.getByRole('button',{name:'← Все проекты',exact:true}).click();await a.getByRole('button',{name:'Открыть',exact:true}).click();await a.getByLabel('Статус',{exact:true}).selectOption('accepted');await a.getByLabel('Комментарий проверяющего',{exact:true}).fill('Looks good');await a.getByRole('button',{name:'Сохранить проверку',exact:true}).click();await a.getByText('Комментарий: Looks good',{exact:true}).waitFor();await a.setViewportSize({width:390,height:844});assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await a.screenshot({path:'.qa/program-design/'+kind+'-mobile.png',fullPage:true});
 }
 const appId=await a.evaluate(async()=>{const api=await import('/static/app/api.js');const app=await api.post('/apps',{name:'Sandbox app',redirect_uris:['https://mini.example/callback']});const listing=await api.get('/app-directory/'+app.id);await api.put('/app-directory/'+app.id,{...listing,kind:'miniapp',category:'Образование',launch_url:'https://mini.example/app',published:true});return app.id});
 await a.route('https://mini.example/app',route=>route.fulfill({contentType:'text/html',body:`<html><body><h1>Sandbox app</h1><script>parent.postMessage({channel:'socialnet-mini-v1',id:'ready-test',method:'ready'},'*');addEventListener('message',e=>{if(e.data.id==='ready-test')document.body.dataset.ready=String(e.data.result.ok)})</script></body></html>`}));
 await a.goto(base+'/mini-apps/'+appId);await a.getByRole('button',{name:'Открыть внутри socialnet',exact:true}).click();await a.getByText('Приложение подключено',{exact:true}).waitFor();assert.equal(await a.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-forms');await a.frameLocator('iframe').locator('body[data-ready="true"]').waitFor();await a.getByRole('button',{name:'Закрыть приложение',exact:true}).click();assert.equal(await a.locator('iframe').count(),0);
 await a.setViewportSize({width:1440,height:1000});await a.goto(base+'/developers?tab=apps');await a.getByRole('button',{name:'Каталог приложений',exact:true}).click();await a.getByRole('heading',{name:'Каталог приложений',exact:true}).waitFor();await a.screenshot({path:'.qa/program-design/apps-desktop.png',fullPage:true});

 for(const width of [360,390,760,761,1440]){
  await a.setViewportSize({width,height:900});
  for(const tab of ['home','apps','testers','crowd']){
   await a.goto(base+'/developers?tab='+tab);
   await a.locator('.developer-nav').waitFor();
   assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' overflow at '+width);
   const mobile=await a.locator('.tabbar').evaluate(e=>getComputedStyle(e).display!=='none');
   assert.equal(mobile,width<=760,'mobile navigation breakpoint '+width);
   if(width===390) await a.screenshot({path:'.qa/program-design/'+tab+'-viewport.png'});
  }
 }
 for(const width of [390,1440]){
 await a.setViewportSize({width,height:900});
 for(const path of ['/','/nearby','/notifications','/services','/wallet','/settings?tab=security']){
 await a.goto(base+path);await a.locator('.content').waitFor();
 if(path==='/'){
 await a.getByLabel('Текст записи',{exact:true}).waitFor();
 await a.locator('.composer-more').click();
 await a.getByRole('button',{name:'Опрос',exact:true}).click();
 await a.getByRole('button',{name:'Опрос',exact:true}).click();
 await a.getByRole('button',{name:'Отложить',exact:true}).click();
 await a.getByRole('button',{name:'Отложить',exact:true}).click();
 await a.getByLabel('Скрыть начало и конец трека',{exact:true}).selectOption('500');
 }

 await a.waitForTimeout(200);
 assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),path+' overflow '+width);
 await a.screenshot({path:'.qa/program-design/ui-'+path.replace(/[^a-z]/g,'')+'-'+width+'.png'});
 }
 }
 assert.deepEqual(errors,[]);console.log('Testers and Crowd create/submit/review/mobile passed');
}catch(e){for(const c of browser.contexts())for(const p of c.pages())console.error('PAGE',p.url(),await p.locator('body').innerText());throw e}finally{await browser.close()}
