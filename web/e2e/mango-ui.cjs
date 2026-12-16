const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.WORKFLOW_PLAYWRIGHT||'playwright');
const root=path.resolve(__dirname,'../static');
const styles=fs.readFileSync(path.join(root,'index.html'),'utf8').match(/<link [^>]*rel="stylesheet"[^>]*>/g).join('');
let fail=true;
const server=http.createServer((req,res)=>{
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1">'+styles+'<body><main id="test"></main>')}
 if(req.url==='/track'){
   if(fail){res.writeHead(503);return res.end()}
   res.writeHead(200,{'Content-Type':'audio/mpeg','Content-Length':'2048'});
   res.write(Buffer.alloc(1024));return setTimeout(()=>res.end(Buffer.alloc(1024)),700);
 }
 const file=path.resolve(root,'.'+req.url.slice(7));
 if(!req.url.startsWith('/static/')||!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);return res.end()}
 res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':file.endsWith('.webp')?'image/webp':'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try {
 const page=await browser.newPage();
 page.setDefaultTimeout(4500);
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('http://127.0.0.1:'+server.address().port);
 const mapping=await page.evaluate(async()=>{
   const {h,render}=await import('/static/vendor/preact/index.js');
   const m=await import('/static/app/mango-ui.js');
   const {MusicDownloads}=await import('/static/app/offlinemusic.js');
   const mount=(c,p,...kids)=>render(h(c,p,...kids),document.getElementById('test'));
   window.show=kind=>mount(m.MangoStatus,{kind,retry:()=>window.didRetry=true});
   window.showDock=()=>mount(m.MangoDock,{},h('a',{href:'/im'},'Сообщения'));
   window.toast=()=>mount(m.MangoToast,{count:1});
   window.track=()=>mount(MusicDownloads,{userId:175,track:{id:'1',title:'Трек',artist:'Автор',url:'/track',duration_sec:3}});
   let q={rows:['A','B','C','D'],current:1};
   const queue=()=>mount('div',{class:'deck-queue'},q.rows.map((label,i)=>h('article',{'data-position':i,key:i},
     h(m.QueueGrip,{index:i,move:(from,delta)=>{q=m.reorder(q.rows,from,from+delta,q.current);queue()}}),
     h('strong',{'aria-current':i===q.current},label))));
   window.queue=queue;
   for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let c=0;c<4;c++){
     const out=m.reorder(q.rows,a,b,c);
     if(out.rows[out.current]!==q.rows[c] || out.rows[b]!==q.rows[a])throw Error('invalid queue');
   }
   return [m.screenFor(403,true),m.screenFor(404,true),m.screenFor(500,true),m.screenFor(503,true),m.screenFor(0,false),...['post','music','video'].map(v=>m.screenFor(410,true,v)),m.screenFor(400,true)];
 });
 assert.deepEqual(mapping,[403,404,500,503,'offline','post','music','video',null]);
 for(const width of [320,390,1024]){
   await page.setViewportSize({width,height:730});
   await page.evaluate(d=>document.documentElement.dataset.theme=d,width===390?'dark':'light');
   for(const k of mapping.slice(0,-1)){
     await page.evaluate(k=>window.show(k),k);
     await page.locator('.mango-console img').evaluate(img=>img.decode());
     assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'overflow '+k);
     if(k===404&&process.env.QA_OUTPUT)await page.screenshot({path:path.join(process.env.QA_OUTPUT,'status-'+width+'.png'),animations:'disabled'});
   }
 }
 await page.getByText('Повторить').click();assert(await page.evaluate(()=>window.didRetry));
 await page.evaluate(()=>window.showDock());await page.waitForTimeout(160);
 await page.keyboard.press('Control+k');await page.getByRole('dialog').waitFor();
 await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.evaluate(()=>window.toast());await page.getByRole('status').waitFor();await page.getByLabel('Скрыть уведомление').click();
 await page.evaluate(()=>window.queue());
 const grip=page.locator('.mango-grip').first(),target=page.locator('article').nth(3);
 await grip.dragTo(target);
 assert.deepEqual(await page.locator('article strong').allTextContents(),['B','C','D','A']);
 assert.equal(await page.locator('[aria-current=true]').textContent(),'B');
 await page.evaluate(()=>window.track());
 const save=page.getByText('Сохранить офлайн');
 await save.click();await page.getByRole('alert').waitFor();
 assert.equal(await page.locator('.mango-done').count(),0);
 fail=false;await save.click();await page.getByText('50%',{exact:true}).waitFor();
 await page.getByText('Сохранено на устройстве').waitFor();
 await page.getByText('Удалить офлайн').click();await page.getByText('Офлайн-копия удалена').waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS 8 statuses, 3 viewport sizes, retry, keyboard, notification, drag, 64 queue cases, failure, progress, cache removal');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
