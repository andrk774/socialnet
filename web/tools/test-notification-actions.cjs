const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const stubs={
 '/app/api.js':'export async function post(path){window.calls.push(path)};export async function del(path){window.calls.push(path)}',
 '/app/ui.js':'export function ErrorLine(){return null}',
 '/app/shellparts.js':'export function Icon(){return null}'
};
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname;
 if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/social-polish.css"><style>#card{position:fixed;bottom:18px;left:12px;right:12px;height:62px;overflow:hidden;background:#eee}#root{padding:8px}</style><div id="card"><div id="root"></div></div><script type="module">import{h,render}from'/vendor/preact/index.js';import{NotificationActions}from'/app/notificationactions.js';window.calls=[];render(h(NotificationActions,{id:1,onChanged(){}}),document.getElementById('root'))</script>`)}
 res.setHeader('Content-Type',p.endsWith('.css')?'text/css':'text/javascript');
 if(stubs[p])return res.end(stubs[p]);
 const file=path.resolve(root,'.'+p);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const width of [320,390,1440]){
   await page.setViewportSize({width,height:700});await page.goto('http://127.0.0.1:'+server.address().port);
   const trigger=page.getByLabel('Действия с уведомлением');await trigger.click();
   const popup=page.locator('.notification-action-list:popover-open');await popup.waitFor();
   assert(await popup.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight}));
   const remove=page.getByRole('button',{name:'Убрать из списка'});
   assert(await remove.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),'Menu clipped by card');
   await page.keyboard.press('Escape');await popup.waitFor({state:'hidden'});assert(await trigger.evaluate(e=>document.activeElement===e));
   await trigger.click();await page.getByRole('button',{name:'Не уведомлять об этом типе'}).click();
   await page.waitForFunction(()=>calls.length===1);assert.deepEqual(await page.evaluate(()=>calls),['/notifications/1/mute']);
  }
  assert.deepEqual(errors,[]);console.log('PASS notification actions: top layer escapes clipping, viewport fit at 320/390/1440, Escape/focus, one mute request.');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
