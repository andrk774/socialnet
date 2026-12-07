const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const root=path.resolve(__dirname,'../static');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<div id="app"></div>');return;}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:'+server.address().port);await page.clock.install();
  await page.evaluate(async()=>{
   window.api=await import('/static/app/api.js');window.session=await import('/static/app/session.js');
   window.fetch=async (_url,init)=>{window.requestStarted=true;return new Promise((_resolve,reject)=>{const s=init.signal;if(s.aborted)reject(s.reason);else s.addEventListener('abort',()=>reject(s.reason),{once:true});});};
   window.outcome='pending';window.api.refresh().then(()=>window.outcome='unexpected',()=>window.outcome='timeout');
  });
  await page.waitForFunction(()=>window.requestStarted);await page.clock.runFor(20001);
  assert.equal(await page.evaluate(()=>window.outcome),'timeout');
  const restored=await page.evaluate(async()=>{window.fetch=async()=>new Response(JSON.stringify({access_token:'synthetic-test-session'}),{headers:{'Content-Type':'application/json'}});return window.api.refresh();});assert.equal(restored,true);
  await page.evaluate(()=>{window.fetch=async (_url,init)=>new Promise((_resolve,reject)=>init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true}));window.outcome='pending';window.session.loadMe().then(()=>window.outcome='unexpected',()=>window.outcome='timeout');});
  await page.clock.runFor(20001);assert.equal(await page.evaluate(()=>window.outcome),'timeout');
  await page.evaluate(()=>{navigator.locks.request('socialnet-refresh',()=>new Promise(resolve=>{window.releaseLock=resolve;}));});
  await page.waitForFunction(()=>window.releaseLock);
  await page.evaluate(()=>{window.outcome='pending';window.api.refresh().then(()=>window.outcome='unexpected',()=>window.outcome='timeout');});
  await page.clock.runFor(20001);assert.equal(await page.evaluate(()=>window.outcome),'timeout');
  await page.evaluate(()=>window.releaseLock());
  console.log('PASS: stalled refresh deadline, retry after timeout, stalled profile deadline, cancellation while another tab holds the refresh lock');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
