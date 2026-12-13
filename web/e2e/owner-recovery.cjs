const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const [url,conv,subject]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try{
  const p=await browser.newPage({viewport:{width:390,height:900}});
  p.setDefaultTimeout(9000);
  p.on('pageerror',e=>console.error(e.message));
  await p.goto(url+'/static/styles.css');
  await p.evaluate(async()=>{
   const api=await import('/static/app/api.js');
   await api.login('reviewer@example.com','password-reviewer');
  });
  await p.goto(url+'/im/'+conv);
  await p.getByRole('button',{name:'Пожаловаться на сообщение'}).first().click();
  const dialog=p.locator('.message-report-dialog');
  const opt=dialog.locator('input[type=checkbox]');
  assert.equal(await opt.isChecked(),false);
  await opt.check();
  await dialog.locator('textarea').last().fill('provided excerpt');
  await dialog.locator('button[type=submit]').click();
  await dialog.waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Меню беседы'}).click();
  await p.getByText('Корзина сообщений',{exact:true}).click();
  await p.getByText('restore example',{exact:true}).first().waitFor();
  p.on('dialog',d=>d.accept());
  const restored=p.waitForResponse(r=>r.url().endsWith('/restore'));
  await p.getByRole('button',{name:'Восстановить',exact:true}).click();
  assert.equal((await restored).status(),200);
  await p.goto(url+'/admin?tab=reports');
  await p.getByText('provided excerpt',{exact:true}).waitFor();
  await p.goto(url+'/admin?tab=users&user='+subject);
  const reset=p.waitForResponse(r=>r.url().endsWith('/password-reset'));
  await p.getByText('Потребовать смену пароля и завершить сеансы',{exact:true}).click();
  assert.equal((await reset).status(),202);
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
