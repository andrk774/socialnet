// Usage: PREVIEW_FIXTURE_DIR=... PLAYWRIGHT_MODULE=... node web/tools/test-app-previews.cjs
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fixtures=process.env.PREVIEW_FIXTURE_DIR;
const shell=JSON.parse(fs.readFileSync(path.join(fixtures,'shell.json'))),content=JSON.parse(fs.readFileSync(path.join(fixtures,'content.json')));
const packages=JSON.parse(fs.readFileSync(path.join(fixtures,'package.json')));
const root=path.resolve(__dirname,'../static');let forbiddenRequests=0;
const server=http.createServer((req,res)=>{
 if(req.url==='/account-secret'||req.url==='/escaped'){forbiddenRequests++;res.end('secret');return;}
 const fixture=req.url==='/'?shell:req.url==='/content'?content:packages[req.url]||null;
 if(fixture){for(const [key,value]of Object.entries(fixture.headers))res.setHeader(key,value);res.end(fixture.body);return;}
 if(req.url==='/api/v1/app-directory/hosting-limits'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({max_bytes:20*1024*1024,max_files:1000}));return;}
 if(req.url==='/api/v1/app-directory/1/previews'){res.setHeader('Content-Type','application/json');res.end('{"items":[]}');return;}
 if(req.url==='/upload-test'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Upload test</title>');return;}
 const file=path.resolve(root,'.'+req.url.split('?')[0]);if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
 try{res.setHeader('Content-Type','text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}
});
(async()=>{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base=`http://127.0.0.1:${server.address().port}`;const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});try{
 const page=await browser.newPage();let httpsCalls=0,cleartextCalls=0;
 await page.route('https://cdn.example.test/**',route=>{httpsCalls++;const css=route.request().url().endsWith('.css');return route.fulfill({status:200,contentType:css?'text/css':'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:css?'main{border:3px solid blue}':'document.body.dataset.library="loaded"'})});
 await page.route('https://api.example.test/**',route=>{httpsCalls++;assert.equal(route.request().headers().authorization,undefined);return route.fulfill({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:'{"message":"connected"}'})});
 await page.route('http://blocked.example.test/**',route=>{cleartextCalls++;return route.abort()});await page.goto(base);const frame=page.frameLocator('iframe');await frame.locator('#sum').click();assert.equal(await frame.locator('#result').textContent(),'15');
 await frame.locator('body[data-network="blocked"]').waitFor();
 const probe=await frame.locator('body').evaluate(e=>({...e.dataset,background:getComputedStyle(e).backgroundColor}));
 for(const key of ['cookie','storage','parent','top','network'])assert.equal(probe[key],'blocked',key);
 assert.equal(probe.background,'rgb(240, 245, 250)');assert.equal(forbiddenRequests,1);assert.equal(page.url(),base+'/');
 for(const width of [390,1440]){await page.setViewportSize({width,height:850});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:path.join(fixtures,`preview-${width}.png`)});}
 await page.goto(base+'/package');const pkg=page.frameLocator('iframe');await pkg.locator('body[data-api="connected"][data-library="loaded"][data-http="blocked"]').waitFor();
 assert.equal(await pkg.locator('#result').textContent(),'15');assert.equal(httpsCalls,3);assert.equal(cleartextCalls,0);
 for(const key of ['cookie','storage','parent'])assert.equal(await pkg.locator('body').getAttribute('data-'+key),'blocked');
 assert.equal(await pkg.locator('main').evaluate(e=>getComputedStyle(e).borderTopWidth),'3px');
 await pkg.locator('#help').click();await pkg.locator('p').filter({hasText:'Help'}).waitFor();
 await page.goto(base+'/upload-test');
 const uploaded=await page.evaluate(async()=>{
  const {readPreviewFiles}=await import('/app/apppreviews.js');
  const files=[new File(['<!doctype html><html><head><link rel="stylesheet" href="style.css"></head><body><main>Hello</main><script src="./app.js"></script><script>window.INJECTED=true</script></body></html>'],'index.html'),new File(['main{color:green}'],'style.css'),new File(['window.TEST=true'],'app.js')];
  const code=await readPreviewFiles(files);let duplicate=false,oversize=false,missing=false;
  try{await readPreviewFiles([files[0],files[0]])}catch{duplicate=true}
  try{await readPreviewFiles([new File(['x'.repeat(20*1024*1024+1)],'index.html')])}catch{oversize=true}
  try{await readPreviewFiles([files[1]])}catch{missing=true}
  const multiple=await readPreviewFiles([...files,new File(['p{}'],'extra.css'),new File(['export const x=1'],'extra.mjs'),new File(['Help'],'help.html')]);
  const larger=await readPreviewFiles([new File(['x'.repeat(300*1024)],'index.html')]);
  return {code,duplicate,oversize,missing,multiple:multiple.files.length,larger:larger.files[0].content.length,executed:window.INJECTED===true};
 });
 assert.equal(uploaded.executed,false);assert(uploaded.duplicate&&uploaded.oversize&&uploaded.missing);assert.equal(uploaded.code.entry,'index.html');assert(uploaded.code.files[0].content.includes('src="./app.js"'));assert.equal(uploaded.multiple,6);assert.equal(uploaded.larger,300*1024);
 await page.evaluate(async()=>{const {h,render}=await import('/vendor/preact/index.js');const {HostedEditor}=await import('/app/hostedapps.js');render(h(HostedEditor,{code:{html:'',css:'',js:'',entry:'index.html',files:[{name:'index.html',content:'<main>Editor</main>'},{name:'app.js',content:'console.log(1)'}]},onChange:c=>window.updatedCode=c,id:1,revision:1,name:'Editor test'}),document.body)});
 await page.getByLabel('Файл для редактирования').selectOption('app.js');await page.locator('textarea').fill('console.log(2)');
 assert.equal(await page.evaluate(()=>window.updatedCode.files[1].content),'console.log(2)');assert(await page.getByRole('button',{name:'Создать тестовую ссылку',exact:true}).isEnabled());
 console.log('PASS: legacy calculator; multi-file package, relative ES modules, secondary HTML, HTTPS script/CSS/API; cleartext blocked; cookie/storage/parent isolation; mobile/desktop; inert import, duplicate and size validation; >256 KiB accepted');
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
