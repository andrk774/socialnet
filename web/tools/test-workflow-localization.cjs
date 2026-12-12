const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map(m=>m[0]).join('');
const members=[{id:8,username:'Автор'},{id:9,username:'Reviewer'}];
let flow={id:1,name:'Release / выпуск',steps:[{label:'Проверка',approver_id:8}],enabled:true,trigger:{kind:'interval',minutes:60,title:'Исходная тема',description:'Исходный текст',next_run_at:'2026-12-13T12:00:00Z'}};
const run={id:'synthetic-run',workflow_id:1,initiator_id:8,title:'Заявка / request',description:'User content',steps:[{label:'Проверка',approver_id:8}],current_step:0,status:'pending',decisions:[{step:0,actor_id:99,decision:'approve',comment:'Не переводить / keep',at:'2026-12-12T12:00:00Z'}]};
const calls=[];
const html='<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+sheets+'</head><body><main id="mount" class="content" style="max-width:1120px;margin:auto;padding:16px;min-width:0"></main><script type="module">import {h,render} from "/static/vendor/preact/index.js";import {WorkflowsPage} from "/static/app/workflows.js";import {setLocale} from "/static/app/i18n.js";window.changeLocale=setLocale;render(h(WorkflowsPage,{myId:8}),document.querySelector("#mount"));window.ready=true;</script></body></html>';
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html);}
 if(u.pathname.startsWith('/api/')){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const raw=Buffer.concat(chunks).toString();const body=raw?JSON.parse(raw):null;
  calls.push({path:u.pathname,method:req.method,body});let data={};
  if(u.pathname==='/api/v1/communities')data={items:[{id:17,name:'Test community'}]};
  else if(u.pathname.endsWith('/workflows')){
   if(req.method==='POST'){flow=body;data={id:flow.id,...(flow.trigger.kind==='webhook'?{trigger_token:'synthetic-workflow-token'}:{})};}
   else data={can_edit:true,flows:[flow],members,runs:[run]};
  }else if(u.pathname.includes('/localization/'))data={locale:u.pathname.split('/').at(-1),strings:{}};
  res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(data));
 }
 const file=path.resolve(root,'.'+u.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.statusCode=404;return res.end();}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'text/css');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.setDefaultTimeout(10000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const posts=()=>calls.filter(c=>c.method==='POST');
  async function roundTrip(){
   const before=posts().length;
   for(const [locale,heading] of [['ru','Сценарии и согласования'],['en','Workflows and approvals']]){
    await page.evaluate(locale=>changeLocale(locale),locale);
    await page.getByRole('heading',{name:heading,exact:true}).waitFor();
    for(const width of [1280,390]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),locale+' overflow at '+width);}
   }
   assert.equal(posts().length,before,'language switching must not submit an action');
  }
  await page.goto('http://127.0.0.1:'+server.address().port+'/?community=17');
  await page.waitForFunction(()=>window.ready);
  await page.getByRole('button',{name:'Изменить',exact:true}).click();
  await page.getByLabel('Название',{exact:true}).fill('Черновик / draft');
  await page.getByLabel('Название этапа',{exact:true}).fill('Review / проверка');
  await page.getByRole('button',{name:'Добавить этап',exact:true}).click();
  await page.getByLabel('Название этапа',{exact:true}).nth(1).fill('Publish / публикация');
  await page.getByLabel('Согласующий',{exact:true}).nth(1).selectOption('9');
  await page.getByRole('button',{name:'Поднять этап 2',exact:true}).click();
  await page.getByLabel('Интервал, минуты',{exact:true}).fill('25');
  await page.getByLabel('Тема автоматической заявки',{exact:true}).fill('Автотема / automatic');
  await page.getByLabel('Описание заявки',{exact:true}).fill('Автотекст / automatic body');
  await page.getByLabel('Тема заявки',{exact:true}).fill('Ручная тема / manual');
  await page.getByLabel('Описание',{exact:true}).fill('Ручной текст / manual body');
  await page.getByLabel('Комментарий',{exact:true}).fill('Решение / decision draft');
  await roundTrip();
  assert.equal(await page.getByLabel('Name',{exact:true}).inputValue(),'Черновик / draft');
  assert.deepEqual(await page.getByLabel('Step name',{exact:true}).evaluateAll(es=>es.map(e=>e.value)),['Publish / публикация','Review / проверка']);
  assert.deepEqual(await page.getByLabel('Approver',{exact:true}).evaluateAll(es=>es.map(e=>e.value)),['9','8']);
  assert.equal(await page.getByLabel('Trigger',{exact:true}).inputValue(),'interval');
  assert.equal(await page.getByLabel('Interval, minutes',{exact:true}).inputValue(),'25');
  assert.equal(await page.getByLabel('Automatic request title',{exact:true}).inputValue(),'Автотема / automatic');
  assert.equal(await page.getByLabel('Request description',{exact:true}).inputValue(),'Автотекст / automatic body');
  assert.equal(await page.getByLabel('Request title',{exact:true}).inputValue(),'Ручная тема / manual');
  assert.equal(await page.getByLabel('Description',{exact:true}).inputValue(),'Ручной текст / manual body');
  assert.equal(await page.getByLabel('Comment',{exact:true}).inputValue(),'Решение / decision draft');
  await page.getByText('Awaiting a decision',{exact:true}).waitFor();
  await page.getByText('Member #99 · Approved',{exact:false}).waitFor();
  await page.getByText('Не переводить / keep',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.locator('.workflow-editor').waitFor({state:'detached'});
  await page.getByText('Automatic · every 25 min',{exact:true}).waitFor();
  assert.deepEqual(posts()[0].body,{id:1,name:'Черновик / draft',steps:[{label:'Publish / публикация',approver_id:9},{label:'Review / проверка',approver_id:8}],enabled:true,trigger:{kind:'interval',minutes:25,title:'Автотема / automatic',description:'Автотекст / automatic body',next_run_at:'2026-12-13T12:00:00Z',rotate_token:false}});
  await page.getByRole('button',{name:'Start approval',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('input[name="title"]').value==='');
  assert.deepEqual({...posts()[1].body,id:'uuid'},{id:'uuid',title:'Ручная тема / manual',description:'Ручной текст / manual body',workflow_id:1});
  assert.match(posts()[1].body.id,/^[0-9a-f-]{36}$/);
  await page.getByRole('button',{name:'Approve',exact:true}).click();
  await page.getByText('Saved',{exact:true}).waitFor();
  assert.deepEqual(posts()[2].body,{step:0,decision:'approve',comment:'Решение / decision draft'});
  await page.getByRole('button',{name:'Edit',exact:true}).click();
  await page.getByLabel('Trigger',{exact:true}).selectOption('webhook');
  await page.getByLabel('Replace the key and disable the previous connection',{exact:true}).check();
  await roundTrip();
  assert.equal(await page.getByLabel('Trigger',{exact:true}).inputValue(),'webhook');
  assert(await page.getByLabel('Replace the key and disable the previous connection',{exact:true}).isChecked());
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await page.getByRole('region',{name:'Event connection',exact:true}).waitFor();
  await roundTrip();
  const token=page.getByLabel('Trigger key',{exact:true});
  assert.equal(await token.inputValue(),'synthetic-workflow-token');assert.equal(await token.getAttribute('type'),'password');
  assert.match(await page.getByLabel('POST request URL',{exact:true}).inputValue(),/\/workflow-hooks\/1$/);
  assert.equal(posts()[3].body.trigger.kind,'webhook');assert.equal(posts()[3].body.trigger.rotate_token,true);
  assert.equal(posts().length,4);assert.deepEqual(errors,[]);
  console.log(JSON.stringify({mockApi:true,editorDraft:true,stepOrderAndApprovers:true,runAndDecisionDrafts:true,webhookToken:true,originalPayloads:true,noActionsOnLocaleChange:true,widths:[1280,390],pageErrors:errors}));
 }finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(e=>{console.error(e);process.exitCode=1;});
