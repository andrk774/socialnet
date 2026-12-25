import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';

const dist=resolve('dist');
const server=createServer(async(req,res)=>{
  const path=resolve(dist,'.'+new URL(req.url,'http://localhost').pathname);
  if(!path.startsWith(dist+sep))return res.writeHead(404).end();
  try {
    const content=await readFile(path);
    res.writeHead(200,{'Content-Type':{'.js':'text/javascript','.css':'text/css','.html':'text/html'}[extname(path)]||'text/plain',
      'Access-Control-Allow-Origin':'*'}).end(content);
  }catch{res.writeHead(404).end()}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,
  channel:process.env.CI||process.env.CHROME_PATH?undefined:'chrome'});
try {
  for (const width of [320,390,768,1280]){
    const p=await browser.newPage({viewport:{width,height:890},reducedMotion:'reduce'});
    const errors=[];
    p.setDefaultTimeout(5000);
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('Внешний запрос')});
    const button=name=>p.getByRole('button',{name,exact:true}).click();
    const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'Переполнение '+width);
    await p.goto(origin+'/index.html');
    await button('В группе');await button('Пример поездки');
    await fit();assert.equal(await p.locator('.transfer').count(),3);
    await button('Изменить Аренда лодки');await fit();
    await p.locator('#sum').fill('0');await button('Сохранить расход');
    await p.getByRole('alert').waitFor();
    await p.locator('#sum').fill('1600,01');await p.locator('#payer').selectOption('3');
    await p.locator('fieldset').getByText('Вера',{exact:true}).click();assert(await p.getByRole('checkbox',{name:'Вера'}).isChecked());
    await button('Сохранить расход');await button('Итог для чата');
    assert.match((await p.locator('.share textarea').inputValue()).replace(/\s/g,''),/12360,01/);
    await button('Тёмная тема');await fit();await button('Один счёт');
    await button('В группе');await button('Удалить Продукты');
    assert.equal(await p.locator('.bill').count(),2);
    await button('Очистить');await button('Очистить всё');
    for (const name of ['Даша','Лёня']) {
      await p.getByPlaceholder('Имя участника').fill(name);
      await button('Добавить');
    }
    await button('Расход');await p.locator('#title').fill('Такси');await p.locator('#sum').fill('120');
    await button('Сохранить расход');await fit();
    assert.equal(await p.locator('.transfer').count(),1);
    assert.deepEqual(errors,[]);await p.close();
  }
  console.log('Групповые расходы проверены на четырёх ширинах.');
}finally{await browser.close();server.close()}
