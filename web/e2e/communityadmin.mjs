import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.argv[2];const browser=await chromium.launch({headless:true});const errors=[];
try{
 const ctx=await browser.newContext({viewport:{width:1440,height:1000}});const page=await ctx.newPage();page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(base);await page.evaluate(async()=>{const api=await import('/static/app/api.js');await api.login('alice@example.com','password-alice');await api.post('/communities',{name:'Дизайн студия',slug:'design_studio'});});
 await page.goto(base+'/c/design_studio/manage');await page.getByRole('heading',{name:'Настройки',exact:true}).waitFor();
 const nav=page.getByRole('navigation',{name:'Управление сообществом'});
 await nav.getByRole('button',{name:'Приглашения',exact:true}).click();await page.getByLabel('Имя пользователя',{exact:true}).fill('bob');await page.getByRole('button',{name:'Пригласить',exact:true}).click();await page.getByRole('button',{name:'Отозвать приглашение',exact:true}).waitFor();
 await nav.getByRole('button',{name:'Чёрный список',exact:true}).click();await page.getByLabel('Имя пользователя',{exact:true}).fill('bob');await page.getByRole('button',{name:'Заблокировать',exact:true}).click();await page.getByRole('button',{name:'Разблокировать',exact:true}).click();await page.getByText('Здесь пока нет пользователей.',{exact:true}).waitFor();
 await nav.getByRole('button',{name:'Сообщения',exact:true}).click();await page.getByRole('switch').uncheck();await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();
 await nav.getByRole('button',{name:'Работа с API',exact:true}).click();await page.getByRole('button',{name:'Callback API',exact:true}).click();await page.getByLabel('Адрес сервера',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Long Poll API',exact:true}).click();await page.getByRole('switch').check();await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();
 await nav.getByRole('button',{name:'Журнал действий',exact:true}).click();await page.locator('.cm-log').first().waitFor();await page.getByLabel('Тип действия',{exact:true}).selectOption('bans');await page.locator('.cm-log').first().waitFor();
 await mkdir('.qa/community-design',{recursive:true});await page.screenshot({path:'.qa/community-design/audit-desktop.png',fullPage:true});
 await nav.getByRole('button',{name:'Подписчики',exact:true}).click();await page.locator('.cm-person').first().waitFor();await page.screenshot({path:'.qa/community-design/members-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.qa/community-design/members-mobile.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.setViewportSize({width:1440,height:1000});await page.getByLabel('Меню аккаунта',{exact:true}).click();await page.getByRole('button',{name:'Добавить аккаунт',exact:true}).click();
 const dialog=page.getByRole('dialog',{name:'Переключение аккаунта'});await dialog.getByLabel('Электронная почта',{exact:true}).fill('bob@example.com');await dialog.getByLabel('Пароль',{exact:true}).fill('password-bob');await dialog.getByRole('button',{name:'Войти',exact:true}).click();
 await page.waitForURL(base+'/');await page.waitForFunction(async()=>{try{const api=await import('/static/app/api.js');return (await api.get('/users/me')).username==='bob'}catch{return false}});
 await page.getByLabel('Меню аккаунта',{exact:true}).click();await page.getByRole('button',{name:/Переключиться на/}).waitFor();await page.screenshot({path:'.qa/community-design/account-menu.png',fullPage:true});
 await page.getByRole('button',{name:/Переключиться на/}).click();await dialog.getByLabel('Электронная почта',{exact:true}).waitFor();assert.equal(await dialog.getByLabel('Электронная почта',{exact:true}).inputValue(),'alice@example.com');
 assert.deepEqual(errors,[]);console.log('Community console, invitations, bans, settings, audit, responsive layout and account switching passed');
}catch(e){for(const c of browser.contexts())for(const p of c.pages())console.error('PAGE',p.url(),await p.locator('body').innerText());throw e}finally{await browser.close()}
