const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),output=process.argv[2]||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'social-reference-'));
fs.mkdirSync(output,{recursive:true});
const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link[^>]*rel="stylesheet"[^>]*>/g)].map(m=>m[0]).join('');
const me={id:8,username:'reference_qa',first_name:'Проверка',last_name:'Интерфейса',email:'fixture@example.test',verified:true};
const docs=[{id:1,title:'Пример отчёта',ext:'txt',size:1024,url:'/fixture.txt',created_at:'2026-12-11T10:00:00Z'},{id:2,title:'Материалы проекта',ext:'zip',size:65536,url:'/fixture.zip',created_at:'2026-12-11T10:00:00Z'}];
const community={id:17,name:'Дизайн студия',slug:'reference',description:'Проверка формы настроек',visibility:'open',my_role:'owner'};
let category='all';
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/v1/')){
  let data={items:[]};
  if(u.pathname==='/api/v1/documents'){category=u.searchParams.get('kind')||'all';const q=u.searchParams.get('q')||'';const items=docs.filter(d=>(category==='all'||category==='text'&&d.ext==='txt'||category==='archive'&&d.ext==='zip')&&d.title.toLowerCase().includes(q.toLowerCase()));data={items,total:items.length};}
  else if(u.pathname==='/api/v1/communities/by-slug/reference')data=community;
  else if(u.pathname==='/api/v1/users/me')data=me;
  else if(u.pathname==='/api/v1/users/8/friends')data={items:[{...me,id:9,username:'test_friend',first_name:'Тестовый',last_name:'Друг'}]};
  res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(data));
 }
 if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+sheets+'<link rel="stylesheet" href="/fixture.css"><main id="mount" class="content"></main>');}
 if(u.pathname==='/fixture.css'){res.setHeader('Content-Type','text/css');return res.end('#mount{max-width:1120px;margin:24px auto;padding:0 16px;min-width:0}@media(max-width:600px){#mount{margin:12px auto;padding:0 12px}}');}
 const file=path.resolve(root,'.'+u.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404).end();return;}
 res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':'text/javascript');res.end(fs.readFileSync(file));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  const page=await browser.newPage(),errors=[],checks=[];page.on('pageerror',e=>errors.push(e.message));
  for(const [module,exportName,props,ready] of [['documents','DocumentsPage',{},'.files-list'],['communityadmin','CommunityAdmin',{slug:'reference'},'.cm-form'],['settingshub','SettingsHub',{},'.settings-body h1'],['friends','FriendsPage',{userId:8},'.friends-layout']]){
   await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
   await page.evaluate(async({module,exportName,props,me})=>{const {h,render}=await import('/static/vendor/preact/index.js');const {setMe}=await import('/static/app/session.js');setMe(me);const component=(await import('/static/app/'+module+'.js'))[exportName];render(h(component,props),document.getElementById('mount'));},{module,exportName,props,me});
   await page.locator(ready).first().waitFor();
   for(const theme of ['light','dark'])for(const width of [1440,768,390]){
    await page.setViewportSize({width,height:1000});await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,module+' overflow '+theme+' '+width);
    const label=module+'-'+theme+'-'+width;checks.push(label);await page.screenshot({path:path.join(output,label+'.png'),fullPage:true});
   }
   if(module==='documents'){
    await page.getByRole('button',{name:'Архивы',exact:true}).click();await page.waitForFunction(()=>document.querySelectorAll('.files-list>li').length===1);assert.equal(category,'archive');
    await page.getByLabel('Поиск файлов',{exact:true}).fill('несуществующий');await page.getByText('Файлы не найдены. Измените запрос или категорию.',{exact:true}).waitFor();checks.push('files-category-and-search');
   }
  }
  assert.deepEqual(errors,[]);const report={checks,pageErrors:errors,data:'synthetic',production:false};fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
