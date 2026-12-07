const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.WORKFLOW_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../static');
const now=new Date().toISOString();let sent=[],patches=[],reviewed=0,published=0,revision=0,value='Feed',publishedValue='Feed',mode='staff';
const ticket={id:42,owner_id:7,subject:'Ошибка загрузки фото',status:'in_progress',kind:'bug',priority:'high',assignee_id:9,revision:3,updated_at:now};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://local');let raw='';for await(const part of req)raw+=part;const body=raw?JSON.parse(raw):{};
 const json=(data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(status===204?'':JSON.stringify(data));};
 if(u.pathname==='/fixture'){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="app"></div></html>');}
 if(u.pathname==='/api/v1/admin/tickets/assignees')return json({items:[{id:9,username:'support',first_name:'Анна',last_name:'Тест'}],more:false});
 if(/\/tickets\/42$/.test(u.pathname)){
  if(req.method==='POST'){sent.push(body);return json(null,204);}
  if(req.method==='PATCH'){patches.push(body);if(body.revision!==ticket.revision)return json({error:{code:'version_conflict',message:'changed'}},409);Object.assign(ticket,body,{revision:ticket.revision+1});return json(null,204);}
  return json({ticket,items:[{id:1,author_id:7,body:'Не открывается фото',staff:false,internal:false,created_at:now},...(mode==='staff'?[{id:2,author_id:9,body:'Закрытый пример',staff:true,internal:true,created_at:now}]:[])],next_cursor:0,permissions:{reply:true,assign:mode==='staff',internal:mode==='staff'}});
 }
 if(u.pathname.endsWith('/tickets'))return json({items:[ticket],next_cursor:0});
 if(u.pathname==='/api/v1/admin/localization/en')return json({locale:'en',permissions:{edit:mode!=='publisher',publish:mode!=='editor'},items:[{key:'nav.feed',source:'Лента',value,revision,reviewed_revision:reviewed,published_revision:published,published_value:publishedValue,updated_at:null}]});
 if(u.pathname.startsWith('/api/v1/admin/localization/en/nav.feed')){
  if(body.revision!==revision)return json({error:{code:'version_conflict',message:'changed'}},409);
  if(req.method==='PUT'){value=body.value;revision++;reviewed=0;}else if(u.pathname.endsWith('/review'))reviewed=revision;else {assert.equal(reviewed,revision);published=revision;publishedValue=value;}
  return json({revision});
 }
 if(u.pathname.startsWith('/api/v1/localization/'))return json({locale:u.pathname.split('/').pop(),strings:{'nav.feed':publishedValue}});
 if(u.pathname.startsWith('/api/'))return json({error:{code:'unauthorized',message:'fixture'}},401);
 const file=path.resolve(root,'.'+u.pathname.slice('/static'.length));
 if(!u.pathname.startsWith('/static/')||!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end();}
 res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/plain'});fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const render=async(module,component,props={})=>{await page.goto(origin+'/fixture');await page.evaluate(async({module,component,props})=>{const {h,render}=await import('/static/vendor/preact/index.js');const m=await import(`/static/app/${module}.js`);render(h(m[component],props),document.getElementById('app'));},{module,component,props});};
  await render('tickets','TicketsPage',{staff:true});await page.getByRole('button',{name:'#42 — Ошибка загрузки фото'}).click();await page.getByText('Закрытый пример',{exact:true}).waitFor();
  await Promise.all([page.waitForResponse(r=>r.request().method()==='GET'&&r.url().includes('/tickets/42')),page.getByRole('combobox',{name:/^Статус/}).selectOption('waiting')]);assert.equal(patches[0].revision,3);
  await page.getByRole('checkbox').check();await page.getByLabel('Закрытый комментарий',{exact:true}).fill('Для сотрудников');await page.getByRole('button',{name:'Сохранить комментарий'}).click();await page.waitForFunction(()=>document.querySelector('textarea')?.value==='');assert.deepEqual(sent[0],{message:'Для сотрудников',internal:true});
  await page.setViewportSize({width:390,height:844});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(process.env.SUPPORT_SCREENSHOT)await page.screenshot({path:process.env.SUPPORT_SCREENSHOT,fullPage:true});
  mode='owner';await render('tickets','TicketsPage');await page.getByRole('button',{name:'#42 — Ошибка загрузки фото'}).click();await page.getByText('Не открывается фото',{exact:true}).waitFor();assert.equal(await page.getByRole('checkbox').count(),0);assert.equal(await page.getByText('Закрытый пример').count(),0);
  mode='editor';await render('localization','LocalizationPanel');await page.getByRole('button',{name:/nav.feed/}).click();assert.equal(await page.getByRole('button',{name:'Опубликовать',exact:true}).count(),0);await page.getByLabel('Перевод',{exact:true}).fill('News feed');await page.getByRole('button',{name:'Сохранить черновик'}).click();await page.getByText('Черновик сохранён.',{exact:true}).waitFor();assert.equal(publishedValue,'Feed');
  mode='publisher';await render('localization','LocalizationPanel');await page.getByRole('button',{name:/nav.feed/}).click();assert(await page.getByLabel('Перевод',{exact:true}).isDisabled());assert(await page.getByRole('button',{name:'Опубликовать',exact:true}).isDisabled());await page.getByRole('button',{name:'Подтвердить проверку'}).click();await page.getByText('Проверка сохранена.',{exact:true}).waitFor();await page.getByRole('button',{name:'Опубликовать',exact:true}).click();await page.getByText('Перевод опубликован.',{exact:true}).waitFor();assert.equal(publishedValue,'News feed');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await render('localization','LanguagePicker');await page.getByRole('combobox').selectOption('en');await page.waitForFunction(()=>document.documentElement.lang==='en');await page.waitForFunction(async()=>{const {translate}=await import('/static/app/i18n.js');return translate('nav.feed')==='News feed';});assert.equal(await page.evaluate(()=>localStorage.getItem('sn-locale')),'en');
  assert.deepEqual(errors,[]);console.log('PASS: staff/owner ticket views, optimistic update, internal reply, editor/publisher permissions, review/publish workflow, runtime language and mobile layout');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
