const path=require('node:path'),fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><link rel="stylesheet" href="/static/styles.css"><div id="app"></div>');return;}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{
   res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');
   res.end(fs.readFileSync(file));
 }catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
 try{
  const context=await browser.newContext();
  const page=await context.newPage(),other=await context.newPage();
  page.setDefaultTimeout(6000);
  const base='http://127.0.0.1:'+server.address().port;
  await page.goto(base);
  await other.goto(base);
  await page.bringToFront();
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await other.evaluate(async()=>{window.api=await import('/static/app/api.js');window.oldPage=true});
  await page.evaluate(async()=>{
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {AccountSwitcher}=await import('/static/app/accountswitcher.js');
    const {setMe}=await import('/static/app/session.js');
    const {savedRoutes}=await import('/static/app/offline.js');
    const cache=await caches.open('sn-offline-routes');
    await cache.put('/offline/routes/abc.json',new Response(JSON.stringify({route:{owner_id:1,id:'abc'}})));
    setMe({id:2});if((await savedRoutes()).length)throw Error('Shared legacy route visible');
    setMe({id:1});if((await savedRoutes()).length!==1)throw Error('Migration failed');
    setMe({id:2});if((await savedRoutes()).length)throw Error('Shared route visible');
    const user={id:2,username:'beta',first_name:'Beta',last_name:'Two',email:'example@example.org'};
    localStorage.setItem('sn-known-profiles',JSON.stringify([{...user,id:1,username:'alpha'}]));
    window.fetch=async(url,options)=>{
      if(url.endsWith('providers'))return Response.json({local:true,providers:[{id:'mango',url:'/api/v1/auth/oidc/mango/start',label:'Войти с Mango ID'}]});
      if(url.endsWith('/legal'))return Response.json({revision:3});
      if(url.endsWith('login'))return Response.json({mfa_required:true,mfa_token:'fixture'});
      if(url.endsWith('verify'))return Response.json({access_token:'synthetic-test-session'});
      throw Error(url);
    };
    render(h(AccountSwitcher,{user}),document.getElementById("app"));
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const create=button('Создать новый аккаунт');
  await button('Добавить аккаунт').click();
  await create.waitFor();
  const dialog=page.getByRole('dialog');
  for(const name of ['Войти','Создать новый аккаунт','Отмена']) {
    const control=dialog.getByRole('button',{name,exact:true});
    assert(await control.isVisible(),name);
  }
  assert(await dialog.getByRole('link',{name:'Войти с Mango ID',exact:true}).isVisible());
  assert.equal(await page.getByText('Войти с Mango ID').getAttribute('href'),'/api/v1/auth/oidc/mango/start?switch=1');
  await page.locator('input[type=password]').fill('login-only');
  await create.click();
  assert.equal(await page.locator('input[autocomplete=new-password]').inputValue(),'');
  await page.locator('input[autocomplete=given-name]').fill('Discard');
  await page.getByRole('checkbox').first().check();
  await button('Вернуться ко входу').click();
  await create.click();
  assert.equal(await page.locator('input[autocomplete=given-name]').inputValue(),'');
  assert.equal(await page.locator('input:checked').count(),0);
  await button('Отмена').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('sn-account-changed')),null);
  await page.getByText('@alpha').click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('sn-known-profiles').includes('email')),false);
  await page.locator('input[type=email]').fill('test@example.com');
  await page.locator('input[type=password]').fill('fixture-password');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await page.locator('input[autocomplete=one-time-code]').fill('123456');
  assert.equal(await create.count(),0);
  assert.equal(await other.evaluate(()=>window.oldPage),true);
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await other.waitForFunction(()=>!window.oldPage,null,{timeout:5000});
  assert.equal(await other.evaluate(()=>localStorage.getItem('sn-offline-owner')),null);
  await page.goto(base);
  await page.setViewportSize({width:360,height:640});
  const registrations=[];
  await page.route('**/api/v1/auth/providers',r=>r.fulfill({json:{local:true,providers:[]}}));
  await page.route('**/api/v1/legal',r=>r.fulfill({json:{revision:3}}));
  await page.route('**/api/v1/auth/register',r=>{
    registrations.push(r.request().postDataJSON());
    return registrations.length===1
      ? r.fulfill({status:409,json:{error:{code:'conflict',message:'already registered'}}})
      : r.fulfill({status:201,json:{access_token:'synthetic-new-session'}});
  });
  await page.evaluate(async()=>{
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {AccountSwitcher}=await import('/static/app/accountswitcher.js');
    render(h(AccountSwitcher,{user:{id:2,username:'beta',first_name:'Beta',last_name:'Two'}}),document.getElementById('app'));
  });
  await button('Добавить аккаунт').click();
  await create.click();
  assert.equal(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth),true);
  for(const [field,value] of Object.entries({'given-name':'Иван','family-name':'Петров',username:'demo_123',email:'demo@example.org','new-password':'test-only-123'})){
    await page.locator('input[autocomplete="'+field+'"]').fill(value);
  }
  const submit=button('Создать аккаунт');
  for(const box of await page.getByRole('checkbox').all()){
    assert(await submit.isDisabled());
    await box.check();
  }
  await submit.click();
  await page.getByRole('alert').waitFor();
  assert.equal(registrations.length,1);
  assert.deepEqual(registrations[0],{first_name:'Иван',last_name:'Петров',username:'demo_123',email:'demo@example.org',password:'test-only-123',
    legal_revision:3,accept_terms:true,age_confirmed:true,pd_consent:true,source:'direct'});
  await page.locator('input[type=email]').fill('new@example.org');
  await Promise.all([page.waitForEvent('framenavigated',f=>f===page.mainFrame()),submit.click()]);
  assert.equal(registrations.length,2);
  assert.equal(registrations[1].email,'new@example.org');
  assert.equal(page.url(),base+'/');
  await page.goto(base+'/?mode=register');
  await page.evaluate(async()=>{
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {AuthPage}=await import('/static/app/auth.js');
    render(h(AuthPage,{}),document.getElementById('app'));
  });
  await submit.waitFor();
  assert.equal(await page.getByRole('checkbox').count(),3);
  await button('Войти').click();
  await button('Создать аккаунт').click();
  await submit.waitFor();
  // Guest signup must send the visible login, even after pasting from a profile or using autofill.
  await page.route('**/api/v1/auth/register',r=>{
    registrations.push(r.request().postDataJSON());
    const field=registrations.length===4?'email':'username';
    return r.fulfill({status:409,json:{error:{code:'conflict',message:'already registered',fields:{[field]:'taken'}}}});
  });
  const username=page.locator('input[autocomplete=username]');
  await page.locator('input[autocomplete=given-name]').fill('Тест');
  await page.locator('input[type=email]').fill('example@example.org');
  await page.locator('input[type=password]').fill(' untouched ');
  for(const box of await page.getByRole('checkbox').all())await box.check();
  for(const [text,reason] of [['dаrk774','кириллиц'],['dark 774','пробел'],['dark-774','латинские'],['ab','32'],['a'.repeat(33),'32'],['bot100','зарезервировано']]){
    await username.fill(text);
    await submit.click();
    assert.equal(await username.getAttribute('aria-invalid'),'true',text);
    assert.match(await username.getAttribute('aria-describedby').then(id=>page.locator('[id="'+id+'"]').innerText()),new RegExp(reason,'i'));
    assert.equal(await username.evaluate(el=>el===document.activeElement),true);
    assert.equal(registrations.length,2);
  }
  for(const [text,expected] of [['dark774','dark774'],[' @dark774\u00a0','dark774'],['\u200bdark774\u200b','dark774'],['a_B','a_B'],['A'.repeat(32),'A'.repeat(32)]]){
    const before=registrations.length;
    await username.fill(text);
    if(before===3)await username.press('Enter');else await submit.click();
    const message=before===3?'Эта почта уже зарегистрирована.':'Это имя пользователя уже занято.';
    await page.getByText(message,{exact:true}).waitFor();
    assert.equal(registrations.length,before+1);
    assert.equal(registrations.at(-1).username,expected);
    assert.equal(registrations.at(-1).password,' untouched ');
    assert.equal(await username.inputValue(),expected);
    assert.notEqual(await username.getAttribute('aria-invalid'),'true');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS: registration in picker and guest view, consent, cancel, retry, provider switch, MFA, cross-tab reload, per-owner offline route migration');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
