import {mkdir} from 'node:fs/promises';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const [base,cid]=process.argv.slice(2), browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH||process.env.CHROME_PATH||undefined}), errors=[];
await mkdir('.qa/operations',{recursive:true});
try {
 const a=await browser.newPage(),b=await browser.newPage();
 for(const [page,user] of [[a,'alice'],[b,'bob']]) {
  page.on('pageerror',e=>errors.push(String(e)));await page.goto(base);
  await page.evaluate(async user=>{const api=await import('/static/app/api.js');await api.login(user+'@example.com','password-'+user)},user);
 }
 await a.goto(base+'/booking');await a.getByRole('button',{name:'Моё расписание',exact:true}).click();
 await a.getByLabel('Название встречи').fill('Консультация');
 const start=new Date(Date.now()+86400000*2);start.setMinutes(0,0,0);
 const local=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:00`;
 await a.getByLabel('Начало',{exact:true}).fill(local(start));await a.getByLabel('Окончание',{exact:true}).fill(local(new Date(+start+3600000)));
 await a.getByRole('button',{name:'Открыть время для записи'}).click();await a.getByRole('heading',{name:'Консультация',exact:true}).waitFor();
 await b.goto(base+'/booking');await b.getByRole('button',{name:'Записаться',exact:true}).click();
 await b.getByRole('button',{name:'Мои записи',exact:true}).click();await b.getByText('Подтверждена',{exact:true}).waitFor();
 await a.getByLabel('Название встречи').fill('Серия встреч');
 const later=new Date(+start+86400000*5);
 await a.getByLabel('Начало',{exact:true}).fill(local(later));
 await a.getByLabel('Окончание',{exact:true}).fill(local(new Date(+later+3600000)));
 await a.getByRole('combobox',{name:'Повторять',exact:true}).selectOption('weekly');
 await a.getByLabel('Всего встреч, включая первую').fill('3');
 await a.getByRole('button',{name:'Открыть серию для записи'}).click();
 await a.getByText('Открыто интервалов для записи: 3',{exact:true}).waitFor();
 assert.equal(await a.getByRole('heading',{name:'Серия встреч',exact:true}).count(),3);
 await a.goto(base+'/workflows?community='+cid);await a.getByRole('button',{name:'Создать сценарий',exact:true}).click();
 await a.getByLabel('Название',{exact:true}).fill('Согласование плана');await a.getByRole('button',{name:'Добавить этап',exact:true}).click();
 await a.getByLabel('Согласующий',{exact:true}).nth(0).selectOption({label:'bob'});
 await a.getByLabel('Согласующий',{exact:true}).nth(1).selectOption({label:'alice'});
 await a.getByRole('button',{name:'Сохранить',exact:true}).click();await a.getByRole('heading',{name:'Согласование плана',exact:true}).waitFor();
 await a.getByLabel('Тема заявки').fill('План выпуска');await a.getByRole('button',{name:'Запустить согласование'}).click();await a.getByText('Ожидает решения',{exact:true}).waitFor();
 await b.goto(base+'/workflows?community='+cid);await b.getByRole('button',{name:'Согласовать',exact:true}).click();
 await b.getByText('Этап 2:',{exact:false}).waitFor();await a.reload();await a.getByRole('button',{name:'Согласовать',exact:true}).click();
 await a.locator('.discover-card strong').filter({hasText:/^Согласовано$/}).waitFor();
 // Trigger the installed listener with a synthetic event, without crashing the page.
 await a.evaluate(()=>{const e=new TypeError('synthetic private text');e.stack='TypeError\n    at test ('+location.origin+'/static/app/booking.js:9:4)';window.dispatchEvent(new ErrorEvent('error',{error:e}))});
 await a.goto(base+'/admin/errors');await a.getByRole('heading',{name:'TypeError',exact:true}).waitFor();await a.getByRole('button',{name:'Отметить решённой'}).click();await a.getByText('1 событий · Решено',{exact:true}).waitFor();
 for(const width of [390,1440]) {await a.setViewportSize({width,height:950});for(const path of ['/booking','/workflows?community='+cid,'/admin/errors']) {
  await a.goto(base+path);await a.locator('.discover h1').waitFor();assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+path+' '+width);
  await a.screenshot({path:'.qa/operations/'+path.split('?')[0].replaceAll('/','-')+'-'+width+'.png',fullPage:true});
 }}
 assert.deepEqual(errors,[]);console.log('Booking create/reserve, two-stage workflow, automatic error collection/resolution, mobile/desktop PASS');
} catch(e) {for(const c of browser.contexts())for(const p of c.pages())console.error(p.url(),await p.locator('body').innerText());throw e} finally {await browser.close()}
