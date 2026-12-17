// Only synthetic accounts created by TestAdminNotificationsBrowser.
import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.argv[2];
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
const errors=[];
const output=process.env.ADMIN_NOTIFICATION_SCREENSHOTS||'.qa/admin-notifications';
async function login(name,path){
 const context=await browser.newContext({viewport:{width:1440,height:1000}});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base);
 await page.locator('.auth-form [name=identifier]').fill(name+'@example.com');
 await page.locator('.auth-form input[autocomplete=current-password]').fill('password-'+name);
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 await page.getByLabel('Меню аккаунта',{exact:true}).waitFor();
 await page.goto(base+path);return page;
}
async function inbox(page){return page.evaluate(async()=>{const api=await import('/static/app/api.js');return (await api.get('/notifications')).items;});}
async function completed(page){await page.getByRole('region',{name:'Рассылка уведомлений'}).getByText('Рассылка завершена',{exact:true}).waitFor();}
try{
 await mkdir(output,{recursive:true});
 const admin=await login('admin','/admin?tab=users');
 const anna=await login('anna','/notifications');
 const bob=await login('bob','/notifications');
 const bell=admin.getByRole('button',{name:'Отправить уведомление: anna',exact:true});
 await admin.setViewportSize({width:390,height:844});
 const cities=admin.locator('.admin-cities');
 await cities.locator('summary').click();
 await cities.getByRole('searchbox').fill('Каз');
 await cities.getByRole('checkbox',{name:/Казань/}).check();
 await cities.getByRole('button',{name:'Готово'}).click();
 await admin.getByText('Показано: 1',{exact:true}).waitFor();
 await admin.getByRole('button',{name:'Выбрать по фильтрам (1)',exact:true}).click();
 await admin.getByRole('button',{name:'Уведомить выбранных',exact:true}).click();
 await admin.getByRole('dialog').getByText('Казань',{exact:true}).waitFor();
 await admin.keyboard.press('Escape');
 await admin.getByRole('button',{name:'Все города',exact:true}).click();
 await admin.getByRole('button',{name:'Выбрать всех пользователей (3)',exact:true}).waitFor();
 assert(await admin.getByRole('button',{name:'Уведомить выбранных',exact:true}).isDisabled());
 await admin.setViewportSize({width:1440,height:1000});
 await bell.click();
 let dialog=admin.getByRole('dialog',{name:'Отправить уведомление',exact:true});
 assert(await dialog.getByRole('button',{name:'Отправить (1)',exact:true}).isDisabled());
 await admin.keyboard.press('Escape');await dialog.waitFor({state:'detached'});
 assert(await bell.evaluate(el=>el===document.activeElement),'focus returns to the bell');
 await bell.press('Enter');
 const email=dialog.getByRole('checkbox',{name:'Также отправить по почте'});
 assert.equal(await email.isChecked(),false);
 await email.check();
 const single='Проверка уведомления\n<script>window.unexpectedScript=true</script>';
 await dialog.getByLabel('Текст уведомления',{exact:true}).fill(single);
 await admin.screenshot({path:output+'/single-desktop.png',fullPage:true});
 await dialog.getByRole('button',{name:'Отправить (1)',exact:true}).click();
 await completed(admin);
 await admin.getByText(/Писем поставлено в очередь/).waitFor();
 await anna.locator('.notif-list .admin-notification-body').getByText(single,{exact:true}).waitFor();
 assert.equal((await inbox(anna)).length,1);assert.equal((await inbox(bob)).length,0);
 assert.equal(await anna.evaluate(()=>window.unexpectedScript),undefined);
 await anna.locator('.notif-list').getByRole('link',{name:'Открыть сообщение'}).click();
 await anna.locator('[id^="message-"]').getByText(single,{exact:true}).waitFor();
 assert.match(anna.url(),/\/im\/\d+/);
 await anna.screenshot({path:output+'/recipient-message.png',fullPage:true});
 await admin.getByRole('button',{name:'Закрыть результат',exact:true}).click();
 await admin.getByRole('checkbox',{name:'Выбрать anna',exact:true}).check();
 await admin.getByRole('checkbox',{name:'Выбрать bob',exact:true}).check();
 await admin.getByRole('button',{name:'Уведомить выбранных',exact:true}).click();
 dialog=admin.getByRole('dialog',{name:'Отправить уведомление',exact:true});
 await dialog.getByLabel('Тип уведомления',{exact:true}).selectOption('team');
 await dialog.getByLabel('Текст уведомления',{exact:true}).fill('Личное от команды: двум пользователям');
 // Simulate a lost response AFTER the real server has accepted the batch.
 const requests=[];let loseResponse=true;
 await admin.route('**/api/v1/admin/notifications',async route=>{
  requests.push(route.request().postDataJSON());
  if(loseResponse){loseResponse=false;const response=await route.fetch();assert.equal(response.status(),202);await route.abort('failed');}
  else await route.continue();
 });
 await dialog.getByRole('button',{name:'Отправить (2)',exact:true}).click();
 await dialog.getByText(/Отправка не подтверждена/).waitFor();
 await dialog.getByRole('button',{name:'Отправить (2)',exact:true}).click();
 await completed(admin);assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);
 await admin.unroute('**/api/v1/admin/notifications');
 assert.equal((await inbox(anna)).length,2);assert.equal((await inbox(bob)).length,1);
 assert.equal((await inbox(bob))[0].type,'admin_team');
 await admin.reload();await completed(admin); // saved job status survives reload
 await admin.getByRole('button',{name:'Закрыть результат',exact:true}).click();
 // All users includes those hidden by search, not just rows currently displayed.
 await admin.getByRole('region',{name:'Управление пользователями'}).getByLabel('Поиск',{exact:true}).fill('anna');
 await admin.getByRole('button',{name:'Найти',exact:true}).click();
 await admin.getByText('Показано: 1',{exact:true}).waitFor();
 await admin.getByRole('button',{name:'Выбрать всех пользователей (3)',exact:true}).click();
 await admin.getByRole('button',{name:'Уведомить выбранных',exact:true}).click();
 dialog=admin.getByRole('dialog',{name:'Отправить уведомление',exact:true});
 await dialog.getByLabel('Текст уведомления',{exact:true}).fill('Служебное уведомление всем тестовым пользователям');
 await admin.setViewportSize({width:390,height:844});
 await admin.screenshot({path:output+'/all-mobile-light.png',fullPage:true});
 const box=await dialog.boundingBox();assert(box.x>=0&&box.x+box.width<=390,'dialog fits phone');
 const sendButton=dialog.getByRole('button',{name:'Отправить (3)',exact:true});
 const sendBox=await sendButton.boundingBox();assert(sendBox.y>=0&&sendBox.y+sendBox.height<=844,'send button stays visible on phone');
 await admin.evaluate(()=>document.documentElement.dataset.theme='dark');
 await admin.screenshot({path:output+'/all-mobile-dark.png',fullPage:true});
 for(let i=0;i<12;i++){await admin.keyboard.press('Tab');assert(await dialog.evaluate(el=>el.contains(document.activeElement)),'keyboard focus stays in dialog');}
 for(let i=0;i<8;i++){await admin.keyboard.press('Shift+Tab');assert(await dialog.evaluate(el=>el.contains(document.activeElement)),'reverse keyboard focus stays in dialog');}
 await dialog.getByRole('button',{name:'Отправить (3)',exact:true}).click();await completed(admin);
 assert.equal((await inbox(admin)).length,1);assert.equal((await inbox(anna)).length,3);assert.equal((await inbox(bob)).length,2);
 await bob.reload();await bob.locator('.notif-list').getByText('Служебное уведомление всем тестовым пользователям',{exact:true}).waitFor();
 await bob.screenshot({path:output+'/recipient-notifications.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: single/multiple/all across search; live inbox and chat; lost-response retry without duplicates; reload; keyboard; mobile light/dark.');
}catch(e){for(const c of browser.contexts())for(const page of c.pages())console.error('PAGE',page.url(),await page.locator('body').innerText());throw e;}
finally{await browser.close();}
