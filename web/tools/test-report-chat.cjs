const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');let calls=0,closed=false;
const msg=(id,body)=>({id,sender_id:2,author:'Автор',body,created_at:'2026-12-01T08:00:00Z',deleted:false,encrypted:false,attachment_count:0});
const server=http.createServer((req,res)=>{
 if(req.url.startsWith('/api/v1/mod/reports/7/conversation')){calls++;res.setHeader('Content-Type','application/json');if(closed){res.writeHead(404).end(JSON.stringify({error:{message:'Жалоба закрыта'}}));return}const older=req.url.includes('before=2');res.end(JSON.stringify({conversation_id:3,target_id:2,items:older?[msg(1,'Ранняя история')]:[msg(3,'<script>window.reportXSS=true</script>'),msg(2,'Сообщение жалобы')],next_cursor:older?null:2}));return}
 if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="mount"></div></html>');return}
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/static\//,'/'),file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end()}
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}/`);
 await page.evaluate(async()=>{const {h,render}=await import('/vendor/preact/index.js');const {ReportChat}=await import('/app/reportchat.js');render(h(ReportChat,{reportId:7}),document.getElementById('mount'))});assert.equal(calls,0);
 const trigger=page.getByRole('button',{name:'Открыть чат по жалобе'});await trigger.click();await page.locator('.report-chat-messages li').first().waitFor();assert.equal(await page.locator('.report-chat-messages li').count(),2);assert.equal(await page.evaluate(()=>window.reportXSS),undefined);
 for(const width of [390,1440]){await page.setViewportSize({width,height:850});assert(await page.getByRole('dialog').evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}))}
 await page.getByRole('button',{name:'Загрузить более ранние'}).click();await page.getByText('Ранняя история',{exact:true}).waitFor();assert.equal(await page.locator('.report-chat-messages li').count(),3);
 closed=true;await page.getByRole('button',{name:'Последние сообщения'}).click();await page.getByText('Жалоба закрыта',{exact:true}).waitFor();assert.equal(await page.locator('.report-chat-messages li').count(),0);
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});assert(await trigger.evaluate(e=>e===document.activeElement));assert.deepEqual(errors,[]);
 console.log('PASS: explicit history access, pagination, escaped content, mobile/desktop, revocation clears history, Escape/focus.');
 }finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
