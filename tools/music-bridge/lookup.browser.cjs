// Run with Playwright available in NODE_PATH. Uses an isolated Chromium profile and fixtures only.
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const extension=__dirname,profile=fs.mkdtempSync(path.join(os.tmpdir(),'socialnet-vk-id-'));
const output=process.env.MUSIC_LOOKUP_TEST_OUTPUT||profile;
const token='test-only-token-do-not-store',base='https://audio.vkuseraudio.ru';
function wav(){const b=Buffer.alloc(44+16000);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(16000,40);return b;}
const record=(id,extra={})=>({owner_id:-2,id,title:'Тестовая песня',artist:'Локальная проверка',duration:1,url:`${base}/test.wav`,...extra});
(async()=>{
 let context;
 try{
  context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE||undefined,
   viewport:{width:1024,height:1000},args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
  const errors=[],apiCalls=[];
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await context.route('**/*',async route=>{
   const request=route.request(),u=new URL(request.url());
   if(u.origin==='https://api.vk.com'&&u.pathname==='/method/audio.getById'){
    const body=new URLSearchParams(request.postData());apiCalls.push({key:body.get('audios'),method:request.method()});
    assert.equal(body.get('access_token'),token);assert(!request.url().includes(token));
    let data;const id=Number(body.get('audios').split('_')[1]);
    if(id===5)data={error:{error_code:15,error_msg:token,request_params:[{key:'access_token',value:token}]}};
    else if(id===6)data={response:[record(999)]};
    else if(id===8){await new Promise(resolve=>setTimeout(resolve,800));data={response:[record(id,{title:'STALE RESPONSE'})]};}
    else if(id===4)data={response:[record(id,{url:`${base}/master.m3u8`})]};
    else if(id===10)data={response:[record(id,{url:''})]};
    else data={response:[record(id)]};
    await route.fulfill({json:data}).catch(()=>{});return;
   }
   if(u.origin===base){
    if(u.pathname==='/broken.wav')return route.fulfill({status:403,body:'denied'});
    return route.fulfill({contentType:'audio/wav',body:wav()});
   }
   if(u.origin==='https://vk.ru')return route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><title>источника fixture</title><div data-audio='[3,-2,"${base}/test.wav","Песня со страницы","Исполнитель",1]'></div><div data-audio='[11,-2,"${base}/broken.wav","Недоступный файл","Исполнитель",1]'></div><script>window.getAudioPlayer=()=>({getCurrentAudio:()=>({id:99,owner_id:-2,title:'Другая песня',artist:'Другой',url:'${base}/wrong.wav'})})</script>`});
   if(u.protocol==='chrome-extension:')return route.continue();
   return route.abort();
  });
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
  const id=new URL(worker.url()).host;
  const vk=await context.newPage();await vk.goto('https://vk.ru/music');
  const popup=await context.newPage();await popup.goto(`chrome-extension://${id}/popup.html`);
  const newPage=context.waitForEvent('page');await popup.locator('#lookupId').click();const page=await newPage;await page.waitForLoadState();
  assert.equal(new URL(page.url()).pathname,'/lookup.html');
  await page.locator('#trackId').fill('-2_3');await page.waitForFunction(()=>!document.getElementById('searchPage').disabled);
  await page.locator('#searchPage').click();await page.locator('#resultTitle').filter({hasText:'Песня со страницы'}).waitFor();
  await page.locator('#previewTrack').click();await page.waitForFunction(()=>!document.getElementById('trackPreview').paused);
  await page.locator('#addTrack').click();await page.waitForFunction(()=>document.getElementById('lookupStatus').textContent.includes('Добавлено'));
  const catalogue=await worker.evaluate(async()=> (await chrome.storage.session.get('catalogue')).catalogue);
  assert.equal(catalogue.length,1);assert.equal(catalogue[0].key,'-2_3');assert.equal(catalogue[0].title,'Песня со страницы');
  console.log('PASS extension popup → page lookup → exact ID → actual audio preview → catalogue');
  await page.locator('#apiOptions').evaluate(node=>node.open=true);
  async function api(key){await page.locator('#trackId').fill(key);await page.locator('#apiToken').fill(token);await page.locator('#searchApi').click();}
  await api('-2_3');await page.waitForFunction(()=>document.getElementById('resultDetails').textContent.includes('API источника'));
  assert.equal(await page.locator('#apiToken').inputValue(),'');
  await page.locator('#addTrack').click();await page.waitForFunction(()=>document.getElementById('lookupStatus').textContent.includes('Добавлено'));
  assert.equal((await worker.evaluate(async()=> (await chrome.storage.session.get('catalogue')).catalogue)).length,1);
  fs.mkdirSync(output,{recursive:true});await page.screenshot({path:path.join(output,'lookup-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#trackId').focus();await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'vkTab');
  await page.screenshot({path:path.join(output,'lookup-mobile.png'),fullPage:true});
  console.log('PASS API success, token field cleared, deduplication, narrow layout and keyboard focus');
  await api('-2_5');await page.waitForFunction(()=>document.getElementById('lookupStatus').textContent.includes('не разрешил'));
  assert(await page.locator('#result').isHidden());assert(!(await page.locator('body').innerText()).includes(token));
  assert(!JSON.stringify(await worker.evaluate(()=>chrome.storage.session.get(null))).includes(token));
  assert(!JSON.stringify(await worker.evaluate(()=>chrome.storage.local.get(null))).includes(token));
  await api('-2_6');await page.waitForFunction(()=>document.getElementById('lookupStatus').textContent.includes('запрошенный ID'));
  assert(await page.locator('#result').isHidden());
  await api('-2_10');await page.waitForFunction(()=>document.getElementById('resultAvailability').textContent.includes('не выдана'));
  assert(await page.locator('#addTrack').isDisabled());
  console.log('PASS permission error, wrong identity, missing URL, no token in UI/storage');
  await api('-2_8');await page.locator('#cancelLookup').click();await page.waitForTimeout(1000);
  assert(await page.locator('#result').isHidden());assert.equal(await page.locator('#lookupStatus').textContent(),'Поиск отменён.');
  await page.locator('#trackId').fill('-2_11');await page.locator('#searchPage').click();await page.locator('#resultTitle').filter({hasText:'Недоступный файл'}).waitFor();
  await page.locator('#previewTrack').click();await page.waitForFunction(()=>/не открылся|Не удалось/.test(document.getElementById('lookupStatus').textContent));
  console.log('PASS cancellation rejects stale result; preview failure is visible');
  await api('-2_4');await page.locator('#assembleTrack').waitFor();assert(await page.locator('#addTrack').isEnabled());
  const opened=context.waitForEvent('page');await page.locator('#assembleTrack').click();const assembler=await opened;await assembler.waitForLoadState();
  await assembler.waitForFunction(()=>document.getElementById('streams').options.length===1);
  assert.equal((await worker.evaluate(()=>chrome.storage.session.get('idLookupStream'))).idLookupStream.key,'-2_4');
  console.log('PASS exact HLS result handed to existing assembler');
  assert(apiCalls.every(c=>c.method==='POST'));assert.equal(errors.length,0,errors.join('\n'));
  console.log('PASS browser integration: no page errors; no requests to production services (all network responses intercepted)');
 }catch(error){
  for(const page of context?.pages()||[])if(page.url().endsWith('/lookup.html'))console.error('Lookup status:',await page.locator('#lookupStatus').textContent());
  throw error;
 }finally{
  await context?.close();
  const resolved=path.resolve(profile),temp=path.resolve(os.tmpdir());
  if(path.dirname(resolved)===temp&&path.basename(resolved).startsWith('socialnet-vk-id-')&&path.resolve(output)!==resolved)fs.rmSync(resolved,{recursive:true,force:true});
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
