// Real Chromium extension + generated public-domain test tones + local fixture server.
// Production services are never written to. Only the isolated test manifest adds loopback access.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const output=path.resolve(process.env.MUSIC_LOOKUP_TEST_OUTPUT||path.join(os.tmpdir(),'music-stream-evidence'));
const fixtures=path.join(output,'fixtures'),downloads=path.join(output,'downloads-'+Date.now());fs.mkdirSync(fixtures,{recursive:true});fs.mkdirSync(downloads,{recursive:true});
const ffmpeg=process.env.FFMPEG||'ffmpeg',ffprobe=process.env.FFPROBE||'ffprobe';
const tone=['-y','-hide_banner','-loglevel','error','-f','lavfi','-i','sine=frequency=440:duration=2','-c:a','aac','-b:a','64k'];
execFileSync(ffmpeg,[...tone,'-f','hls','-hls_time','0.5','-hls_segment_type','fmp4','-hls_fmp4_init_filename','hls-init.mp4','-hls_segment_filename','hls-%03d.m4s','list.m3u8'],{cwd:fixtures});
execFileSync(ffmpeg,[...tone,'-f','dash','-seg_duration','0.5','-use_template','1','-use_timeline','1','-init_seg_name','dash-init-$RepresentationID$.mp4','-media_seg_name','dash-$Number%03d$.m4s','list.mpd'],{cwd:fixtures});
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'socialnet-music-stream-')),extension=path.join(profile,'extension');fs.mkdirSync(extension);
for(const name of fs.readdirSync(__dirname))if(/\.(js|html|css|json)$/.test(name))fs.copyFileSync(path.join(__dirname,name),path.join(extension,name));
const manifest=JSON.parse(fs.readFileSync(path.join(extension,'manifest.json')));manifest.host_permissions.push('http://127.0.0.1/*');fs.writeFileSync(path.join(extension,'manifest.json'),JSON.stringify(manifest));
const base='https://audio.vkuseraudio.ru/',uploads=[],saved=new Map(),receipts=new Map();let unknown=false,unavailableMedia=false;
const server=http.createServer(async(req,res)=>{
 try{
  if(req.url==='/static/app/session.js'){res.setHeader('Content-Type','text/javascript');return res.end('export const me=()=>({id:7});');}
  if(req.url==='/static/app/api.js'){res.setHeader('Content-Type','text/javascript');return res.end(`export async function refresh(){const r=await fetch('/fixture/auth/refresh',{method:'POST'});return r.ok;}export async function get(p){const r=await fetch('/fixture'+p);if(!r.ok){const e=Error('HTTP '+r.status);e.status=r.status;throw e;}return r.json();}export const post=async(p,body)=>{const r=await fetch('/fixture'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('HTTP '+r.status);return r.json();};export async function upload(p,file,fields){const form=new FormData();form.set('file',file);for(const[k,v]of Object.entries(fields||{}))form.set(k,v);const r=await fetch('/fixture'+p,{method:'POST',body:form});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}`);}
  if(req.url==='/fixture/auth/refresh'||req.url==='/fixture/users/me'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({id:7}));}
  if(req.url.startsWith('/audio/')){const id=req.url.split('/').pop().replace('.mp3',''),item=uploads.find(t=>t.id===id);res.statusCode=unavailableMedia?503:item?200:404;res.setHeader('Content-Type','audio/mp4');return res.end(item?.data);}
  if(req.url==='/fixture/music/imports/capabilities'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({version:1,features:['playlist_identity','inspect','duplicates']}));}
  if(req.url==='/fixture/music/imports/inspect'){let raw='';for await(const c of req)raw+=c;const items=JSON.parse(raw).items.map(v=>({key:v.key,state:receipts.has(v.key)?'imported':'new',track:receipts.get(v.key)}));res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({items}));}
  if(req.url==='/fixture/music/imports/duplicates'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({groups:[],more:false}));}
  if(req.url.startsWith('/fixture/music/imports/tracks/')){const item=receipts.get(decodeURIComponent(req.url.split('/').pop()));res.statusCode=item?200:404;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(item||{}));}
  if(req.url==='/fixture/tracks'&&req.method==='POST'){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);const body=Buffer.concat(chunks);
   const form=await new Response(body,{headers:{'content-type':req.headers['content-type']}}).formData(),file=form.get('file');
   const data=Buffer.from(await file.arrayBuffer()),id=`11111111-1111-1111-1111-${String(uploads.length+1).padStart(12,'0')}`;
   uploads.push({id,data,name:file.name,title:form.get('title')});saved.set(id,{id,uploader_id:7,duration_sec:2,url:'/audio/'+id+'.mp3'});assert.match(form.get('import_key'),/^vk:-?\d+_\d+$/);receipts.set(form.get('import_key'),saved.get(id));
   res.setHeader('Content-Type','application/json');if(unknown){res.end('');return;}return res.end(JSON.stringify({id}));
  }
  if(req.url.startsWith('/fixture/tracks/')){const item=saved.get(req.url.split('/').pop());res.statusCode=item?200:404;res.setHeader('Content-Type','application/json');return res.end(JSON.stringify(item||{}));}
  res.setHeader('Content-Type','text/html; charset=utf-8');res.end('<!doctype html><title>Local SocialNet fixture</title><h1>Test music library</h1>');
 }catch(e){res.statusCode=500;res.end(e.message);}
});
function probe(file){const data=JSON.parse(execFileSync(ffprobe,['-v','error','-show_entries','stream=codec_name:format=duration','-of','json',file],{encoding:'utf8'}));assert.equal(data.streams[0].codec_name,'aac');assert(Number(data.format.duration)>1.9&&Number(data.format.duration)<2.2);return data;}
(async()=>{
 let context;
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;
  context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,acceptDownloads:true,downloadsPath:downloads,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
  const errors=[];context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));let retryCount=0,slowStarted=false;
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin===origin||u.protocol==='chrome-extension:')return route.continue();
   if(u.origin!==new URL(base).origin)return route.abort();
   const name=u.pathname.slice(1);
   if(name==='broken.m3u8')return route.fulfill({body:'#EXTM3U\n#EXT-X-MAP:URI="hls-init.mp4"\n#EXTINF:2,\nmissing.m4s\n#EXT-X-ENDLIST'});
   if(name==='slow.m3u8')return route.fulfill({body:'#EXTM3U\n#EXT-X-MAP:URI="hls-init.mp4"\n#EXTINF:2,\nslow.m4s\n#EXT-X-ENDLIST'});
   if(name==='slow.m4s'){slowStarted=true;await new Promise(r=>setTimeout(r,2000));return route.fulfill({body:fs.readFileSync(path.join(fixtures,'hls-000.m4s'))}).catch(()=>{});}
   if(name==='hls-000.m4s'&&++retryCount===1)return route.fulfill({status:503,body:'temporary failure'});
   const file=path.join(fixtures,path.basename(name));if(!fs.existsSync(file))return route.fulfill({status:404,body:'missing'});
   return route.fulfill({body:fs.readFileSync(file),contentType:name.endsWith('mpd')?'application/dash+xml':name.endsWith('m3u8')?'application/vnd.apple.mpegurl':'audio/mp4'});
  });
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
  const downloadsReady=async(page,count)=>{
   const until=Date.now()+25000;
   while(Date.now()<until){
    const files=await worker.evaluate(()=>chrome.downloads.search({state:'complete'}));
    if(files.length===count&&await page.locator('#save').isEnabled())return files;
    await page.waitForTimeout(100);
   }
   throw Error(`Expected ${count} complete browser downloads`);
  };
  const lookup=await context.newPage();await lookup.goto(`chrome-extension://${id}/lookup.html`);
  const cdp=await context.newCDPSession(lookup);await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads,eventsEnabled:true});
  const add=async(key,file)=>lookup.evaluate(async({key,file,base})=>{
   const result=await chrome.runtime.sendMessage({op:'collect',items:[{key,title:'Test tone '+key,artist:'Fixture',duration:2,stream:base+file}]});if(!result.itemAvailable)throw Error(result.error||'not added');
  },{key,file,base});
  await add('-2_100','list.m3u8');await add('-2_101','list.mpd');
  const page=await context.newPage();await page.goto(`chrome-extension://${id}/downloads.html`);await page.locator('#auto').click();
  await downloadsReady(page,2);
  const files=await worker.evaluate(()=>chrome.downloads.search({state:'complete'}));assert.equal(files.length,2);
  for(const f of files){assert(path.resolve(f.filename).startsWith(downloads+path.sep));probe(f.filename);}
  assert(retryCount>=2);console.log('PASS real HLS/fMP4 and DASH/SegmentTemplate automatic downloads, retry, ffprobe AAC duration');
  await page.locator('#stop').click();await page.locator('#auto').click();await page.waitForTimeout(500);
  assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,2);console.log('PASS automatic restart creates no duplicate downloads');
  await page.locator('#stop').click();await add('-2_102','broken.m3u8');await page.locator('#auto').click();
  await page.waitForFunction(()=>document.body.textContent.includes('HTTP 404'));assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,2);
  await page.locator('#stop').click();await add('-2_103','slow.m3u8');await page.locator('#auto').click();
  const start=Date.now();while(!slowStarted&&Date.now()-start<10000)await page.waitForTimeout(25);assert(slowStarted,'slow segment started');await page.locator('#stop').click();await page.waitForFunction(()=>!document.getElementById('save').disabled);
  assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,2);console.log('PASS incomplete segment and cancellation never save a partial file');
  await page.screenshot({path:path.join(output,'downloads-queue.png'),fullPage:true});
  const site=await context.newPage();await site.goto(origin+'/music');
  const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
  // Use the same permissions and injection sequence as the toolbar; only fixture origin is added in test manifest.
  await popup.evaluate(async origin=>{const [tab]=await chrome.tabs.query({url:origin+'/*'});const r=await chrome.runtime.sendMessage({op:'allow',tabId:tab.id,origin});if(r.error)throw Error(r.error);await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','bridge.js']});await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['auto-import.js']});},origin);
  await site.getByRole('button',{name:'Включить автоперенос',exact:true}).click();
  await site.waitForFunction(()=>Object.keys(JSON.parse(localStorage.getItem('sn-vk-import-7')||'{"tracks":{}}').tracks).length===2,{},{timeout:25000});
  await site.getByRole('button',{name:'Остановить автоперенос',exact:true}).click();assert.equal(uploads.length,2);
  for(const item of uploads){const file=path.join(output,item.name);fs.writeFileSync(file,item.data);probe(file);}
  await site.getByRole('button',{name:'Включить автоперенос',exact:true}).click();await site.waitForTimeout(1000);assert.equal(uploads.length,2);
  await site.getByRole('button',{name:'Остановить автоперенос',exact:true}).click();
  console.log('PASS complete extension → HLS/DASH builder → bridge → real multipart upload to local server, no duplicate on restart');
  unknown=true;await add('-2_104','list.m3u8');await site.getByRole('button',{name:'Включить автоперенос',exact:true}).click();
  await site.waitForFunction(()=>JSON.parse(localStorage.getItem('sn-vk-import-7')||'{}').phases?.['audio:-2_104']?.status==='retry',{},{timeout:25000});
  await site.waitForFunction(()=>JSON.parse(localStorage.getItem('sn-vk-import-7')||'{"tracks":{}}').tracks['-2_104'],{},{timeout:25000});
  assert.equal(uploads.length,3);await site.getByRole('button',{name:'Остановить автоперенос',exact:true}).click();
  console.log('PASS lost acknowledgement recovers automatically from server receipt without a second upload');
  // Delete one actual Chromium download, then use the public re-download control.
  const firstKey=await worker.evaluate(async id=>Object.entries(await chrome.storage.local.get(null)).find(([key,value])=>key.startsWith('downloadedAudio:')&&value.id===id)?.[0].split(':')[1],files[0].id);
  assert(firstKey,'download receipt identifies the exact source track');
  await worker.evaluate(id=>chrome.downloads.removeFile(id),files[0].id);
  assert.equal(fs.existsSync(files[0].filename),false);
  assert.equal(await worker.evaluate(key=>AudioDownloadHistory.check(key),firstKey),null);
  await page.locator('#refresh').click();
  await page.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Треки: 5,'));
  for(const box of await page.locator('#list input').all())await box.uncheck();
  await page.locator('label').filter({hasText:firstKey}).locator('input').check();
  page.once('dialog',d=>d.accept());await page.locator('#redownload').click();
  await downloadsReady(page,3);
  const restored=await worker.evaluate(()=>chrome.downloads.search({state:'complete'}));assert.equal(restored.length,3);
  const newest=restored.sort((a,b)=>b.id-a.id)[0];assert(fs.existsSync(newest.filename));probe(newest.filename);
  console.log('PASS deleted local file is downloaded again by the queue button and decodes as complete AAC');
  await site.getByRole('button',{name:'Предварительная проверка',exact:true}).click();
  await site.getByText('Перед переносом',{exact:true}).waitFor();assert.equal(uploads.length,3);
  await site.getByRole('button',{name:'Проверить результат',exact:true}).click();
  await site.waitForFunction(()=>document.body.textContent.includes('Треков с замечаниями: 2 / 5'));
  const exported=site.waitForEvent('download');await site.getByRole('button',{name:'Скачать отчёт',exact:true}).click();
  await exported;await worker.evaluate(async()=>{for(let i=0;i<100;i++){const files=await chrome.downloads.search({state:'complete'});if(files.some(f=>f.filename.endsWith('vk-socialnet-transfer.json')))return;await new Promise(r=>setTimeout(r,100));}throw Error('report download did not complete');});
  const reportFile=await worker.evaluate(async()=>(await chrome.downloads.search({state:'complete'})).find(f=>f.filename.endsWith('vk-socialnet-transfer.json')).filename);assert(path.resolve(reportFile).startsWith(downloads+path.sep));const reportPath=path.join(output,'transfer-report.json');fs.copyFileSync(reportFile,reportPath);
  const report=JSON.parse(fs.readFileSync(reportPath));assert.equal(report.items.filter(t=>t.audio_available===true).length,3);assert.equal(report.items.filter(t=>t.state==='new').length,2);
  assert(!JSON.stringify(report).includes(base));assert.equal(uploads.length,3);
  unavailableMedia=true;await site.getByRole('button',{name:'Проверить результат',exact:true}).click();
  await site.waitForFunction(()=>document.body.textContent.includes('Треков с замечаниями: 5 / 5'));unavailableMedia=false;
  console.log('PASS read-only preflight, real media HEAD verification, failure reporting and JSON export');
  await site.screenshot({path:path.join(output,'automatic-transfer.png'),fullPage:true});
  // Actual browser close/reopen: session grants and CDN URLs must not survive.
  await context.close();context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
  await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===origin||u.protocol==='chrome-extension:'?route.continue():route.abort();});
  const resumedWorker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const recovered=await resumedWorker.evaluate(async()=>({items:await VKCatalogue.read(),state:await chrome.storage.session.get(null)}));
  assert.equal(recovered.items.length,5);assert(recovered.items.every(t=>!t.url&&!t.stream&&!t.cover));assert(!JSON.stringify(recovered.state).includes(base));
  const site2=await context.newPage();await site2.goto(origin+'/music');
  assert.equal(await site2.evaluate(()=>Object.keys(JSON.parse(localStorage.getItem('sn-vk-import-7')).tracks).length),3);
  const popup2=await context.newPage();await popup2.goto(`chrome-extension://${id}/popup.html`);
  await popup2.evaluate(async origin=>{const [tab]=await chrome.tabs.query({url:origin+'/*'});const r=await chrome.runtime.sendMessage({op:'allow',tabId:tab.id,origin});if(r.error)throw Error(r.error);await chrome.scripting.executeScript({target:{tabId:tab.id},files:['core.js','bridge.js']});await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',files:['auto-import.js']});},origin);
  await site2.getByRole('button',{name:'Включить автоперенос',exact:true}).click();
  await site2.waitForFunction(()=>document.body.textContent.includes('Аудио и обложка готовы'));
  await site2.getByRole('button',{name:'Остановить автоперенос',exact:true}).click();assert.equal(uploads.length,3);
  await popup2.evaluate(async base=>{const r=await chrome.runtime.sendMessage({op:'collect',items:[{key:'-2_100',title:'Test tone -2_100',artist:'Fixture',duration:2,stream:base+'list.m3u8'}]});if(r.error)throw Error(r.error);},base);
  const updated=await resumedWorker.evaluate(()=>VKCatalogue.read());assert.equal(updated.filter(t=>t.stream).length,1);assert.equal(updated.find(t=>t.key==='-2_100').stream,base+'list.m3u8');
  await site2.setViewportSize({width:390,height:844});await site2.screenshot({path:path.join(output,'restored-mobile.png'),fullPage:true});
  console.log('PASS real Chromium restart restores metadata and receipts, no duplicate upload, fresh source reattached');

  assert.equal(errors.length,0,errors.join('\n'));console.log('PASS no browser page errors; no production writes');
 }catch(e){if(context)for(const p of context.pages())console.error('PAGE',p.url(),(await p.locator('body').innerText().catch(()=>'' )).slice(-2500));throw e;}
 finally{await context?.close();await new Promise(resolve=>server.close(resolve));
  const resolved=path.resolve(profile),temp=path.resolve(os.tmpdir());if(path.dirname(resolved)===temp&&path.basename(resolved).startsWith('socialnet-music-stream-'))fs.rmSync(resolved,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
