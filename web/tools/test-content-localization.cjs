const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const artifactDir=process.env.E2E_SCREENSHOTS||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mango-localization-'));fs.mkdirSync(artifactDir,{recursive:true});
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${['styles','trust','social-polish','mobile-layout','reference-density'].map(x=>'<link rel="stylesheet" href="/static/'+x+'.css">').join('')}</head><body><div id="test"></div><script type="module">
import {h,render} from '/static/vendor/preact/index.js';
import {useLocale,setLocale} from '/static/app/i18n.js';
import {SearchPage} from '/static/app/search.js';
import {PhotoComments} from '/static/app/photocomments.js';
import {ReportButton} from '/static/app/report.js';
import {NotificationMenu} from '/static/app/notificationmenu.js';
window.changeLocale=setLocale;
function Harness(){useLocale();return h('main',{style:'max-width:780px;padding:16px;box-sizing:border-box'},h(SearchPage),h(PhotoComments,{id:'test-photo'}),h(ReportButton,{target:{type:'post',id:77}}),h(NotificationMenu,{unread:1,onRead:()=>{}}))}
render(h(Harness),document.querySelector('#test'));window.ready=true;
</script></body></html>`;
(async()=>{
 const requests=[],server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
  if(url.pathname.startsWith('/api/')){
   let data='';req.on('data',c=>data+=c);req.on('end',()=>{requests.push({path:url.pathname,method:req.method,data});res.setHeader('Content-Type','application/json');
    if(url.pathname==='/api/v1/reports'&&req.method==='POST'){res.statusCode=201;return res.end(JSON.stringify({id:42,status:'open'}));}
    if(url.pathname.includes('/localization/'))return res.end(JSON.stringify({locale:url.pathname.split('/').at(-1),strings:{}}));
    if(url.pathname.includes('/photos/')&&url.pathname.endsWith('/comments'))return res.end(JSON.stringify({items:[{id:1,username:'tester',name:'Автор',text:'Русский текст пользователя',created_at:new Date().toISOString()}],next_cursor:null}));
    if(url.pathname.endsWith('/notifications'))return res.end(JSON.stringify({items:[{id:8,type:'video_ready',body:'Пользовательский текст уведомления',created_at:new Date().toISOString(),read:false}],unread:1}));
    res.end('{}');
   });return;
  }
  const file=path.resolve(root,url.pathname.replace(/^\/static\//,''));if(!file.startsWith(path.resolve(root)+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'application/octet-stream');fs.createReadStream(file).pipe(res);
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'networkidle'});await page.waitForFunction(()=>window.ready);
  await page.evaluate(()=>changeLocale('en'));
  await page.getByRole('heading',{name:'Search',exact:true}).waitFor();await page.getByRole('tab',{name:'People',exact:true}).waitFor();
  await page.getByLabel('Photo comment',{exact:true}).waitFor();await page.getByText('Русский текст пользователя',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Report',exact:true}).click();await page.getByRole('option',{name:'Abuse',exact:true}).waitFor({state:'attached'});
  await page.locator('.report-form select').selectOption({label:'Abuse'});await page.getByRole('button',{name:'Send report',exact:true}).click();
  const receipt=page.locator('[role="status"]').filter({has:page.locator('a[href="/reports/mine"]')});
  await receipt.waitFor();
  assert.equal(await receipt.evaluate(el=>el.firstChild.textContent.trim()),'Your report has been sent to the moderators.');
  assert.match(await receipt.getByRole('link').innerText(),/^№42\b/);
  assert.equal(JSON.parse(requests.find(r=>r.path==='/api/v1/reports').data).reason,'Оскорбления');
  await page.getByRole('button',{name:'Open notifications',exact:true}).click();await page.getByText('Video processed and published',{exact:true}).waitFor();await page.getByText('Пользовательский текст уведомления',{exact:true}).waitFor();
  await page.locator('summary[aria-label="Notification actions"]').click();await page.getByRole('button',{name:'Mute this notification type',exact:true}).waitFor();
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const box=await page.locator('.notification-action-list').boundingBox();await page.screenshot({path:path.join(artifactDir,'social-localization-'+width+'.png'),fullPage:true});assert.ok(box&&box.x>=0&&box.y>=0&&box.x+box.width<=width+1&&box.y+box.height<=900+1,JSON.stringify({width,box}));}
  await page.keyboard.press('Escape');assert.equal(await page.locator('.notification-actions details[open]').count(),0);assert.equal(await page.locator('.notification-action-list:visible').count(),0);
  await page.evaluate(()=>changeLocale('ru'));await page.getByRole('heading',{name:'Поиск',exact:true}).waitFor();await page.getByLabel('Комментарий к фотографии',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);const result={mockApi:true,localeSwitch:true,userTextUnchanged:true,reasonPayloadUnchanged:true,notificationPopoverFits:[1280,390],escapeClosesMenu:true,pageErrors:errors};fs.writeFileSync(path.join(artifactDir,'social-localization-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
