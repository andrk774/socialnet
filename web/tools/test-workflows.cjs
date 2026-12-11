const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),output=process.argv[2]||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'workflow-ui-'));
fs.mkdirSync(output,{recursive:true});
const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map(m=>m[0]).join('');
const members=[{id:8,username:'Admin'},{id:9,username:'Reviewer'}],flows=[],saves=[];
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/v1/')){
  let data={items:[]};
  if(u.pathname==='/api/v1/communities')data={items:[{id:17,name:'Test community'}]};
  if(u.pathname==='/api/v1/communities/17/workflows'){
   if(req.method==='POST'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);const flow=JSON.parse(Buffer.concat(chunks));saves.push(flow);
    const id=flow.id||1,index=flows.findIndex(f=>f.id===id),saved={...flow,id};if(index<0)flows.push(saved);else flows[index]=saved;
    data={id,...(flow.trigger?.kind==='webhook'?{trigger_token:'f'.repeat(64)}:{})};
   }else data={can_edit:true,flows,members,runs:[]};
  }
  res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(data));
 }
 if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+sheets+'<style>#mount{max-width:1120px;margin:auto;padding:16px;min-width:0}</style><main id="mount" class="content"></main>');}
 const file=path.resolve(root,'.'+u.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});const page=await browser.newPage({viewport:{width:1440,height:1800}}),errors=[],checks=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+'/fixture?community=17');
  await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {WorkflowsPage}=await import('/static/app/workflows.js');render(h(WorkflowsPage,{myId:8}),document.getElementById('mount'));});
  await page.getByRole('button',{name:'Создать сценарий',exact:true}).click();
  await page.getByLabel('Название',{exact:true}).fill('Release approval');
  await page.getByLabel('Название этапа',{exact:true}).fill('Review');
  await page.getByRole('button',{name:'Добавить этап',exact:true}).click();await page.getByLabel('Название этапа',{exact:true}).nth(1).fill('Publish');
  await page.getByRole('button',{name:'Поднять этап 2',exact:true}).click();assert.equal(await page.getByLabel('Название этапа',{exact:true}).first().inputValue(),'Publish');checks.push('keyboard-reorder');
  await page.getByRole('button',{name:'Перетащить этап 1',exact:true}).dragTo(page.locator('.workflow-approval').nth(1).locator('header'));await page.waitForFunction(()=>document.querySelector('.workflow-approval input').value==='Review');checks.push('drag-reorder');
  await page.getByLabel('Запуск',{exact:true}).selectOption('interval');await page.getByLabel('Интервал, минуты',{exact:true}).fill('4');
  assert.equal(await page.locator('.workflow-editor').evaluate(e=>e.checkValidity()),false);checks.push('interval-validation');
  await page.getByLabel('Интервал, минуты',{exact:true}).fill('15');await page.getByLabel('Тема автоматической заявки',{exact:true}).fill('Scheduled review');
  for(const theme of ['light','dark'])for(const width of [1440,390,320]){
   await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'overflow '+theme+' '+width);
   const label=theme+'-'+width;checks.push(label);await page.screenshot({path:path.join(output,label+'.png'),fullPage:true});
  }
  await page.getByRole('button',{name:'Сохранить',exact:true}).click();await page.locator('.workflow-editor').waitFor({state:'detached'});
  assert.equal(saves[0].trigger.minutes,15);assert.equal(saves[0].steps.length,2);await page.getByText('Автоматически · каждые 15 мин',{exact:true}).waitFor();checks.push('save-schedule');
  await page.getByRole('button',{name:'Изменить',exact:true}).click();await page.getByLabel('Запуск',{exact:true}).selectOption('webhook');await page.getByRole('button',{name:'Сохранить',exact:true}).click();
  await page.getByRole('region',{name:'Подключение события'}).waitFor();assert.equal(await page.getByLabel('Ключ запуска',{exact:true}).getAttribute('type'),'password');assert.match(await page.getByLabel('Адрес для POST-запроса').inputValue(),/\/workflow-hooks\/1$/);checks.push('one-time-secret');
  await page.getByRole('button',{name:'Закрыть',exact:true}).click();await page.getByRole('region',{name:'Подключение события'}).waitFor({state:'detached'});
  await page.getByRole('button',{name:'Изменить',exact:true}).click();assert.equal(await page.getByLabel('Запуск',{exact:true}).inputValue(),'webhook');assert.equal(await page.getByLabel('Заменить ключ и отключить прежнее подключение').isChecked(),false);checks.push('secret-not-reopened');
  assert.deepEqual(errors,[]);const report={checks,pageErrors:errors,data:'synthetic',production:false};fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
