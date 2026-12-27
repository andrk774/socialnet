// Real form UI against a disposable httptest/PostgreSQL server. No production accounts.
const {chromium}=require(process.env.WORKFLOW_PLAYWRIGHT||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const [base,out]=process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
fs.mkdirSync(out,{recursive:true});
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 const ctx=await browser.newContext({viewport:{width:1365,height:1000},locale:'ru-RU',serviceWorkers:'block'});
 const page=await ctx.newPage();const errors=[];let failed=false;
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('Failed to load resource'))errors.push(m.text());});
 try{
  await page.goto(base+'/forms');
  await page.getByLabel('Почта или логин',{exact:true}).fill('anna@example.com');
  await page.getByLabel('Пароль',{exact:true}).fill('password-anna');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await page.locator('.forms-page').waitFor();
  await page.goto(base+'/forms?article=SN-101');
  await page.locator('[name=context_article]').waitFor();
  assert.ok(await page.locator('[name=context_article]').isChecked());
  await page.locator('[name=context_link]').fill('https://example.org/help');
  const title=page.getByLabel('Тема заявки',{exact:true});
  await title.fill('Афиша события Mango');
  await page.getByLabel('Что нужно сделать',{exact:true}).fill('Подготовить афишу к субботе. Материалы приложены.');
  await page.locator('.forms-page input[type=file]').setInputFiles({name:'brief.txt',mimeType:'text/plain',buffer:Buffer.from('Browser fixture')});
  await page.locator('[name=consent]').check();
  await page.route('**/api/v1/forms/submissions',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'test_outage',message:'Проверка: сервис временно недоступен'}})}));
  await page.getByRole('button',{name:'Отправить заявку',exact:true}).click();
  await page.getByText('Проверка: сервис временно недоступен',{exact:true}).waitFor();
  assert.equal(await title.inputValue(),'Афиша события Mango');
  assert.equal(await page.locator('[name=files]').evaluate(e=>e.files.length),1);
  assert(await page.locator('[name=consent]').isChecked());
  await page.screenshot({path:path.join(out,'forms-desktop-error.png'),fullPage:true});
  await page.unroute('**/api/v1/forms/submissions');
  // All form fields and submission are reachable without a pointer.
  await title.focus();
  const focused=[];
  for(let i=0;i<7;i++){await page.keyboard.press('Tab');focused.push(await page.evaluate(()=>document.activeElement.getAttribute('name')||document.activeElement.getAttribute('type')));}
  assert.deepEqual(focused,['text','context_article',null,'context_link','files','consent','submit']);
  const sending=page.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/forms/submissions'));
  await page.keyboard.press('Enter');
  const payload=(await sending).postDataJSON();
  assert.equal(payload.context.article,'SN-101');
  assert.ok(payload.context.build.startsWith('SocialNet Web '));
  assert.equal(payload.context.link,'https://example.org/help');
  await page.getByText('Заявка сохранена. Статус передачи появится ниже.',{exact:true}).waitFor();
  await page.getByRole('heading',{name:'Афиша события Mango',exact:true}).waitFor();
  // Reset to the article's original subject. No earlier submission details should carry over.
  assert.equal(await title.inputValue(),'Вопрос по статье SN-101');
  assert.equal(await page.locator('[name=context_link]').inputValue(),'');
  assert.equal(await page.locator('.forms-page [name=text]').inputValue(),'');
  assert.ok(!(await page.locator('[name=consent]').isChecked()));
  await page.screenshot({path:path.join(out,'forms-desktop.png'),fullPage:true});
  await page.reload();
  await page.getByRole('heading',{name:'Афиша события Mango',exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:path.join(out,'forms-mobile.png'),fullPage:true});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow');
  await page.getByLabel('Тема заявки',{exact:true}).fill('Мобильная заявка');
  await page.getByLabel('Что нужно сделать',{exact:true}).fill('Без вложений');
  await page.locator('[name=consent]').check();
  await page.getByRole('button',{name:'Отправить заявку',exact:true}).click();
  await page.getByRole('heading',{name:'Мобильная заявка',exact:true}).waitFor();
  // The server commits a ticket, but its first HTTP response is lost.
  await page.goto(base+'/help?article=SN-102');
  await page.getByText('Задать вопрос по статье',{exact:true}).click();
  await page.locator('.support-page textarea').first().fill('Помогите настроить приватность');
  await page.locator('[name=context_link]').fill('https://example.org/privacy');
  page.on('dialog',dialog=>dialog.accept());
  const sendTicket=page.getByRole('button',{name:'Отправить обращение',exact:true});
  let first;
  await page.route('**/api/v1/tickets',async route=>{
    if(route.request().method()!=='POST')return route.continue();
    const response=await route.fetch();
    assert.equal(response.status(),201);
    first=await response.json();
    return route.fulfill({status:503,json:{error:{code:'lost_response',message:'Не удалось получить подтверждение'}}});
  });
  await sendTicket.click();
  await page.getByText('Не удалось получить подтверждение').waitFor();
  await page.unroute('**/api/v1/tickets');
  const replay=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/tickets'));
  await sendTicket.click();
  const receipt=await replay;
  assert.equal(receipt.status(),200);
  assert.equal((await receipt.json()).id,first.id);
  await page.getByText(/Статья SN-102/).first().waitFor();
  assert.ok((await page.locator('main').innerText()).includes('https://example.org/privacy'));
  await page.screenshot({path:path.join(out,'ticket-replay.png'),fullPage:true});
  assert.equal(errors.length,0,errors.join('\n'));
  fs.writeFileSync(path.join(out,'result.json'),JSON.stringify({ok:true,checks:['real login and form API','ticket committed before network error and retried once','503 retains text/files/consent','article, user link and build survive retry','keyboard submit','persisted after reload','desktop and 390px mobile','no horizontal overflow','mobile submission without files','no JS or CSP errors']},null,2));
  console.log('PASS forms browser');
 }catch(e){failed=true;await page.screenshot({path:path.join(out,'failure.png'),fullPage:true});console.error(e);}
 finally{await browser.close();}
 if(failed)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
