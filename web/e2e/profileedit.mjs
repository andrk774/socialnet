import {createRequire} from 'node:module';import {mkdir} from 'node:fs/promises';import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');const base=process.argv[2];const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:process.env.PLAYWRIGHT_CHANNEL?{channel:process.env.PLAYWRIGHT_CHANNEL}:{})});const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>errors.push(String(e)));await page.goto(base);
 await page.locator('input[name="identifier"]').fill('alice@example.com');
 await page.locator('input[name="password"]').fill('password-alice');
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 await page.locator('.shell').first().waitFor();
 await page.goto(base+'/edit');
 assert.equal(new URL(page.url()).pathname, '/edit');
 const nav=page.getByRole('navigation',{name:'Редактирование профиля'});
 await page.getByLabel('Владение языками',{exact:true}).fill('Русский, English');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();
 await nav.getByRole('button',{name:'Контакты',exact:true}).click();await page.getByLabel('Город',{exact:true}).fill('Тестовый город');await page.getByLabel('Мобильный телефон',{exact:true}).fill('+7 000 000 00 00');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();
 await nav.getByRole('button',{name:'Профиль',exact:true}).click();await page.waitForFunction(()=>document.querySelector('input[aria-label="Владение языками"]')?.value==='Русский, English');
 await page.getByRole('button',{name:'Добавить',exact:true}).click();let dialog=page.getByRole('dialog',{name:'Запись: Родственники'});await dialog.getByLabel('Родство',{exact:true}).selectOption('Родитель');await dialog.getByLabel('Имя родственника',{exact:true}).fill('Тестовый родственник');await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText('Тестовый родственник',{exact:true}).waitFor();
 await mkdir('.qa/profile-design',{recursive:true});await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'.qa/profile-design/profile.png',fullPage:true});
 for(const [section,name] of [['Образование','Учебное заведение'],['Карьера','Место работы'],['Военная служба','Воинская часть']]){
  await nav.getByRole('button',{name:section,exact:true}).click();await page.getByRole('button',{name:'Добавить',exact:true}).click();dialog=page.getByRole('dialog',{name:`Запись: ${section}`});await dialog.getByLabel(name,{exact:true}).fill(`Тест: ${section}`);
  if(section==='Карьера')await page.screenshot({path:'.qa/profile-design/career-dialog.png',fullPage:true});
  await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText(`Тест: ${section}`,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Изменить',exact:true}).click();await dialog.getByLabel(name,{exact:true}).fill(`Обновлено: ${section}`);await dialog.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByText(`Обновлено: ${section}`,{exact:true}).waitFor();
 }
 await nav.getByRole('button',{name:'Интересы',exact:true}).click();await page.getByLabel('Любимые игры',{exact:true}).fill('Тестовая игра');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();
 await page.reload();await page.waitForFunction(()=>document.querySelector('textarea[aria-label="Любимые игры"]')?.value==='Тестовая игра');
 await nav.getByRole('button',{name:'Жизненная позиция',exact:true}).click();await page.getByLabel('Главное в жизни',{exact:true}).selectOption('Саморазвитие');await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByRole('status').filter({hasText:'Изменения сохранены'}).waitFor();await page.screenshot({path:'.qa/profile-design/beliefs.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'.qa/profile-design/mobile.png',fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);console.log('Profile sections, persistence, entry dialogs/editing and mobile layout passed');
}catch(e){for(const c of browser.contexts())for(const p of c.pages())console.error('PAGE',p.url(),await p.locator('body').innerText());throw e}finally{await browser.close()}
