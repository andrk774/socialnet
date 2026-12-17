// Two independent browser sessions connected to the Go test server and a temporary database.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const origin=process.argv[2];
assert.ok(origin.startsWith('http://127.0.0.1:'));
const errors=[],changes=[];
const settings='/settings?tab=general';
const card=(page,kind)=>page.locator('.for-'+kind);
const option=(page,kind,id)=>card(page,kind).locator('[data-choice="'+id+'"]');
const chosen=(page,kind,id)=>card(page,kind).locator('[data-choice="'+id+'"][aria-pressed=true]').waitFor();
const save=async page=>{
  await page.locator('.effect-save').click();
  await page.locator('.effect-footer [role=status]').filter({hasText:'Сохранено'}).waitFor();
};
const shots=process.env.EFFECT_SHOTS;
async function screenshot(page,name) {
  if(shots)await page.locator('.animation-settings').screenshot({path:path.join(shots,name+'.png')});
}
async function open(browser,options={}) {
  const page=await browser.newPage({locale:'ru-RU',serviceWorkers:'block',...options});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(r.url().endsWith('/users/me/animations')&&r.method()==='PATCH') changes.push(r.postDataJSON());
    if(r.url().includes('/bookmarks/')||r.url().endsWith('/reactions'))errors.push('unexpected action '+r.method());
  });
  await page.addInitScript(()=>{
    const NativeSocket=window.WebSocket;
    window.WebSocket=class extends NativeSocket {
      constructor(...args) {
        super(...args);
        window.disconnectTestSocket=()=>this.close();
      }
    };
  });
  const login=await page.context().request.post(origin+'/api/v1/auth/login',{
    data:{email:'alice@example.com',password:'password-alice'}
  });
  assert.equal(login.status(),200);
  const connected=page.waitForResponse(r=>r.url().endsWith('/users/me/animations') && r.status()===200);
  await page.goto(origin+settings);
  await connected;
  try{await page.locator('.animation-settings').waitFor();}
  catch(e){console.error(new URL(page.url()).pathname,errors,await page.locator('h1').allTextContents());throw e;}
  return page;
}
async function move(page){
  await page.mouse.move(100,140);
  await page.mouse.move(250,210,{steps:8});
  return page.locator('.sn-cursor-trail').count();
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try {
  const desktop=await open(browser,{viewport:{width:1366,height:950}});
  const phone=await open(browser,{viewport:{width:390,height:840},hasTouch:true,isMobile:true,colorScheme:'dark'});
  const toggle=p=>p.locator('.trail-setting [role=switch]');
  await chosen(desktop,'heart','classic');
  await chosen(phone,'bookmark','classic');
  assert.equal(await move(desktop),0);
  await desktop.evaluate(()=>{
    window.events=[];
    document.addEventListener('animationstart',e=>{
      if(e.target.matches('.effect-preview .action-mark')) window.events.push(e.animationName);
    });
  });
  for (const [id,event] of [['spark','sn-pop'],['classic','sn-heartbeat'],['glow','sn-glow'],['bubbles','sn-pop']]){
    await desktop.evaluate(()=>{window.events=[];});
    await option(desktop,'heart',id).click();
    await desktop.waitForFunction(name=>window.events.includes(name),event);
  }
  await card(desktop,'heart').locator('.effect-preview').click();
  await desktop.waitForFunction(()=>window.events.length===2);
  await toggle(desktop).click();
  await option(phone,'bookmark','spark').click();
  assert.equal(changes.length,0);
  await save(desktop);
  await chosen(phone,'heart','bubbles');
  await chosen(phone,'bookmark','spark');
  await save(phone);
  await chosen(desktop,'bookmark','spark');
  assert.deepEqual(changes,[{heart:'bubbles',cursor_trail:true},{bookmark:'spark'}]);
  console.log('PASS previews, live synchronization, independent edits');
  await screenshot(desktop,'light');
  await phone.locator('.animation-settings').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
  await screenshot(phone,'mobile-dark');
  if(shots)await desktop.locator('.appearance-theme').screenshot({path:path.join(shots,'theme.png')});
  assert.equal(await move(desktop),1);
  await desktop.waitForFunction(()=> {
    const canvas=document.querySelector('.sn-cursor-trail');
    return canvas?.getContext('2d').getImageData(100,140,160,90).data.some((v,i)=>i%4===3&&v>10);
  });
  assert.equal(await desktop.locator('.sn-cursor-trail').evaluate(e=>getComputedStyle(e).pointerEvents),'none');
  await desktop.locator('.sn-cursor-trail').waitFor({state:'detached',timeout:1750});
  assert.equal(await move(phone),0);
  await desktop.emulateMedia({reducedMotion:'reduce'});
  await desktop.locator('.motion-reduced').waitFor();
  assert.equal(await move(desktop),0);
  await option(desktop,'heart','spark').click();
  assert.equal(await card(desktop,'heart').locator('svg').evaluate(e=>getComputedStyle(e).animationName),'none');
  await desktop.emulateMedia({reducedMotion:'no-preference'});
  await desktop.reload();
  await chosen(desktop,'heart','bubbles');
  await chosen(desktop,'bookmark','spark');
  assert.equal(await toggle(desktop).getAttribute('aria-checked'),'true');
  assert.equal(await move(desktop),1);
  await toggle(phone).click();
  await option(phone,'heart','off').click();
  await save(phone);
  await chosen(desktop,'heart','off');
  assert.equal(await move(desktop),0);
  console.log('PASS disabled, desktop, idle cleanup, touch, reduced motion, reload and remote off');
  await desktop.locator('.theme-track button').nth(2).click();
  assert.equal(await desktop.locator('html').getAttribute('data-theme'),'dark');
  await screenshot(desktop,'dark');
  await desktop.locator('.theme-track button').nth(1).click();
  assert.equal(await desktop.locator('html').getAttribute('data-theme'),'light');
  await desktop.locator('.theme-track button').first().click();
  assert.equal(await desktop.locator('html').getAttribute('data-theme'),null);
  for(const width of [320,360,430,760,920,1100,1450]){
    await desktop.setViewportSize({width,height:900});
    const overflow=await desktop.locator('.animation-settings,.appearance-theme,.effect-card,.trail-setting,.theme-track').evaluateAll(nodes=>
     nodes.filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(overflow,[],'overflow at '+width+' '+JSON.stringify(overflow));
  }
  await desktop.route('**/users/me/animations',r=>r.request().method()==='PATCH'?r.fulfill({status:503,json:{error:'retry'}}):r.continue());
  await option(desktop,'bookmark','glow').click();
  await desktop.locator('.effect-save').click();
  await desktop.locator('.animation-settings [role=alert]').waitFor();
  await chosen(phone,'bookmark','spark');
  await desktop.unroute('**/users/me/animations');
  await save(desktop);
  await chosen(phone,'bookmark','glow');
  await desktop.context().setOffline(true);
  await desktop.evaluate(()=>window.disconnectTestSocket());
  await option(phone,'heart','spark').click();
  await save(phone);
  await chosen(desktop,'heart','off');
  const refreshed=desktop.waitForResponse(r=>r.url().endsWith('/users/me/animations') && r.status()===200);
  await desktop.context().setOffline(false);
  await refreshed;
  await chosen(desktop,'heart','spark');
  console.log('PASS resync after a lost connection');
  assert.deepEqual(errors,[]);
  console.log('PASS themes, responsive layout 320–1450, save failure and retry');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
