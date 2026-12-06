// Local-only, synthetic browser proof of the security boundary lost by legacy offline replay.
const http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const source="<!doctype html><script>try{document.title=localStorage.getItem('synthetic-marker')}catch(e){document.title='sandbox-blocked'}</script>";
const server=http.createServer((req,res)=>{res.setHeader('Content-Type','text/html');if(req.url!='/legacy-cache'&&req.url!='/seed'){res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; sandbox allow-scripts");res.setHeader('X-Content-Type-Options','nosniff')}res.end(req.url==='/seed'?'<!doctype html><title>seed</title>':source)});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,channel:'chrome'});try{const page=await browser.newPage();const base=`http://127.0.0.1:${server.address().port}`;await page.goto(base+'/seed');await page.evaluate(()=>localStorage.setItem('synthetic-marker','synthetic-readable'));
 for(const [path,want]of [['/network','sandbox-blocked'],['/legacy-cache','synthetic-readable'],['/retained-headers-cache','sandbox-blocked']]){await page.goto(base+path);assert.equal(await page.title(),want);console.log(path+': '+want)}
 console.log('PASS: legacy header loss reproduces origin-boundary failure; preserving CSP blocks synthetic storage access. Local Chromium fixture, not physical Android.');
 }finally{await browser.close();server.close()}})().catch(e=>{console.error(e);server.close();process.exitCode=1});
