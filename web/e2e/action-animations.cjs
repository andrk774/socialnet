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
  await page.locator('.effect-footer .effect-save').click();
  await page.locator('.effect-footer [role=status]').filter({hasText:'Сохранено'}).waitFor();
};
const shots=process.env.EFFECT_SHOTS;
async function screenshot(page,name) {
  if(shots)await page.locator('.animation-settings').screenshot({path:path.join(shots,name+'.png')});
}
async function open(browser,options={},username="alice") {
  const page=await browser.newPage({locale:'ru-RU',serviceWorkers:'block',...options});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(r.url().endsWith('/users/me/animations')&&r.method()==='PATCH') changes.push(r.postDataJSON());
    if(r.url().includes('/bookmarks/')||r.url().endsWith('/reactions'))errors.push('unexpected action '+r.method());
  });
  await page.addInitScript(()=>{
    window.plays=[];
    const animate=Element.prototype.animate;
    Element.prototype.animate=function(frames,options){
      if(options?.id)window.plays.push(options.id);
      return animate.call(this,frames,options);
    };
    const NativeSocket=window.WebSocket;
    window.WebSocket=class extends NativeSocket {
      constructor(...args) {
        super(...args);
        window.disconnectTestSocket=()=>this.close();
      }
    };
  });
  const login=await page.context().request.post(origin+'/api/v1/auth/login',{
    data:{email:username+'@example.com',password:'password-'+username}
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
async function verifySocial(browser,desktop,phone){
  const field=(page,id)=>page.locator('#motion-'+id);
  const master=page=>page.locator('.motion-master [role=switch]');
  const played=(page,name)=>page.waitForFunction(kind=>window.plays.includes('sn-'+kind),name);
  const waitStyle=(page,kind,value)=>page.waitForFunction(([k,v])=>document.querySelector('#motion-'+k)?.value===v,[kind,value]);
  const keys=['messages','receipts','notifications','subscriptions','friends','music','stories','gifts','coins','navigation','comments','search'];
  await desktop.setViewportSize({width:1366,height:950});
  const count=changes.length;
  for(const key of keys) {
    const picker=field(desktop,key);
    const styles=await picker.locator('option').evaluateAll(all=>all.map(o=>o.value));
    assert.equal(styles.length,4);
    await picker.selectOption('off');
    assert.equal(await desktop.locator('.social-effect[data-kind="'+key+'"] button').isDisabled(),true);
    await picker.selectOption(styles[1]);await played(desktop,key);
  }
  assert.equal(changes.length,count);
  await save(desktop);
  await waitStyle(phone,'search','zoom');
  for(const key of keys)assert.equal(await field(phone,key).inputValue(),await field(desktop,key).inputValue());
  await field(phone,'search').selectOption('scan');
  await field(phone,'music').selectOption('off');
  await save(phone);
  await waitStyle(desktop,'music','off');
  await master(desktop).click();await save(desktop);
  await phone.locator('.motion-master [aria-checked=false]').waitFor();
  assert.equal(await phone.locator('.social-effect').count(),0);
  assert.equal(await desktop.evaluate(()=>localStorage.getItem('sn-page-loader-'+localStorage.getItem('sn-offline-owner'))),'off');
  await desktop.reload();
  await desktop.locator('.motion-master [aria-checked=false]').waitFor();
  await desktop.locator('#q').focus();
  assert.equal(await desktop.evaluate(()=>window.plays.includes('sn-search')),false);
  await desktop.keyboard.press('Escape');
  await master(phone).click();await save(phone);
  await waitStyle(desktop,'messages','pop');
  assert.equal(await field(desktop,'music').inputValue(),'off');
  assert.equal(await field(desktop,'search').inputValue(),'scan');
  await desktop.emulateMedia({reducedMotion:'reduce'});
  await desktop.locator('.social-effect[data-kind=search] button').click();
  assert.equal(await desktop.evaluate(()=>window.plays.includes('sn-search')),false);
  await desktop.emulateMedia({reducedMotion:'no-preference'});
  await desktop.locator('#q').focus();
  await played(desktop,'search');
  await desktop.keyboard.press('Escape');
  console.log('PASS 12 social styles, preview, remote master pause and restore, search, reduced motion');

  const bob=await open(browser,{viewport:{width:1140,height:850}},'bob');
  await desktop.goto(origin+'/u/bob');
  await desktop.getByRole('button',{name:'Добавить в друзья',exact:true}).first().click();
  await played(desktop,'friends');await played(bob,'notifications');
  console.log('PASS friend request and remote notification');
  // All transfer requests below are fulfilled in the isolated browser, with both rejected and successful responses.
  await desktop.route('**/api/v1/gifts/catalog',r=>r.fulfill({json:{items:[{id:1,name:'Тестовый подарок',price:2}]}}));
  await desktop.route('**/api/v1/users/*/gifts',r=>r.fulfill({json:{balance:8}}));
  let attempts=0;
  await desktop.route('**/api/v1/wallet/transfer',r=>++attempts===1
    ?r.fulfill({status:422,json:{error:{message:'Проверочный отказ'}}})
    :r.fulfill({json:{balance:6}}));
  await desktop.getByRole('button',{name:'Подарки и донаты'}).click();
  await desktop.getByRole('button',{name:'Отправить подарок'}).click();
  await desktop.getByRole('button',{name:/Тестовый подарок/}).click();
  await desktop.getByRole('button',{name:/Подтвердить за/}).click();
  await played(desktop,'gifts');
  await desktop.locator('.creator-support input[name=amount]').fill('2');
  const transfer=async()=>{
    desktop.once('dialog',d=>d.accept());
    await desktop.getByRole('button',{name:'Перевести монеты'}).click();
  };
  await transfer();
  await desktop.getByText('Проверочный отказ',{exact:false}).first().waitFor();
  assert.equal(await desktop.evaluate(()=>window.plays.includes('sn-coins')),false);
  await transfer();
  await played(desktop,'coins');
  assert.equal(attempts,2);
  await desktop.route('**/api/v1/stories/feed',r=>r.fulfill({json:{items:[{
    author:{id:17,username:'test',first_name:'Проба',last_name:''},
    stories:[{id:17,caption:'Фото',photo:{url:'/static/music-play.svg'}}],all_seen:false
  }]}}));
  await desktop.route('**/api/v1/stories/17/view',r=>r.fulfill({status:204}));
  await desktop.goto(origin+'/');
  await desktop.locator('.story-card:not(.story-create)').first().click();
  await played(desktop,'stories');
  console.log('PASS simulated gift, rejected transfer, successful transfer, story opening');
  await desktop.goto(origin+'/im/u/'+process.argv[3]);
  await desktop.locator('.chat-form textarea').fill('Первое');
  await desktop.locator('.chat-form button.primary').click();
  await desktop.locator('.sn-receipt[aria-label="Отправлено"]').waitFor();
  await played(desktop,'messages');
  const chat=desktop.url();
  await desktop.evaluate(()=>window.plays=[]);
  await desktop.locator('.chat-form textarea').fill('Второе');
  await desktop.locator('.chat-send').click();
  await played(desktop,'messages');
  assert.equal(await desktop.locator('.sn-receipt[aria-label="Отправлено"]').count(),2);
  await bob.goto(chat);
  await desktop.locator('.sn-receipt[aria-label="Прочитано"]').nth(1).waitFor();
  await played(desktop,'receipts');
  await desktop.reload();
  await desktop.locator('.sn-receipt[aria-label="Прочитано"]').nth(1).waitFor();
  assert.deepEqual(await desktop.evaluate(()=>window.plays.filter(x=>['sn-messages','sn-receipts'].includes(x))),[]);
  await desktop.locator('.chat-top button[aria-label^="Поиск"]').click();
  const lens=desktop.locator('.sn-search-lens');
  await lens.waitFor();
  assert.equal(await lens.locator('svg').evaluate(e=>getComputedStyle(e).animationName),'sn-scan');
  if(shots)await desktop.locator('.chat-search-box').screenshot({path:path.join(shots,'lens.png')});
  await desktop.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await lens.locator('svg').evaluate(e=>getComputedStyle(e).animationName),'none');
  await desktop.emulateMedia({reducedMotion:'no-preference'});
  await desktop.locator('.chat-search-box input').fill('Первое');
  await lens.waitFor({state:'detached'});
  assert.equal(await desktop.locator('.chat-log .msg').count(),1);
  console.log('PASS sent, read by second client, reload without replays and chat search');
  await desktop.goto(origin+'/u/alice');
  await desktop.locator('.post-comment-action').first().click();
  const toolbar=desktop.locator('.comment-attachment-toolbar').first();
  await toolbar.waitFor();
  assert.equal(await toolbar.locator('button svg').count(),5);
  assert.equal(await toolbar.innerText(),'');
  if(shots)await toolbar.screenshot({path:path.join(shots,'toolbar.png')});
  for(const name of ['Фото','Музыка','Видео','Файл','Стикеры']){
    await toolbar.getByRole('button',{name,exact:true}).click();
    await desktop.locator('dialog.comment-attachment-dialog[open]').waitFor();
    await desktop.keyboard.press('Escape');
    await desktop.locator('dialog.comment-attachment-dialog[open]').waitFor({state:'detached'});
  }
  await desktop.locator('.comment-form input').first().fill('Проверка');
  await desktop.locator('.comment-form button.primary').first().click();
  await desktop.locator('li.comment').first().waitFor();
  await played(desktop,'comments');
  await desktop.locator('.sidenav a[href="/im"]').first().click();
  await played(desktop,'navigation');
  await bob.close();
  await desktop.goto(origin+settings);await field(desktop,'search').waitFor();
  console.log('PASS five accessible attachment dialogs, comment appearance, navigation');
}

async function verifyMotion(desktop,phone) {
  await desktop.setViewportSize({width:1366,height:950});
  const pick=(kind,value)=>desktop.locator('#motion-'+kind).selectOption(value);
  await desktop.locator('.trail-setting [role=switch]').click();
  for(const style of ['glow','bubbles','spark','ribbons']) {
    await desktop.locator('[data-trail="'+style+'"]').click();
    await save(desktop);
    await phone.locator('[data-trail="'+style+'"][aria-pressed=true]').waitFor();
    assert.equal(await move(desktop),1);
    await desktop.locator('.sn-cursor-trail[data-style="'+style+'"]').waitFor();
    assert.equal(await move(phone),0);
  }
  await pick('page_loader','wave');
  await pick('download','bar');
  await pick('carousel','coverflow');
  await pick('cart','pulse');
  await pick('cart','fly');
  await save(desktop);
  await phone.waitForFunction(()=>document.querySelector('#motion-carousel').value==='coverflow');
  assert.equal(await phone.locator('#motion-download').inputValue(),'bar');
  if(shots){
    await desktop.locator('.motion-panels').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await desktop.locator('.motion-panels').screenshot({path:path.join(shots,'new-cards.png')});
  }
  console.log('PASS four cursor effects, settings previews and remote selections');
  // Deliberately pause each phase of startup instead of depending on network speed.
  let goBoot,goSession,goList;
  const boot=new Promise(r=>goBoot=r), session=new Promise(r=>goSession=r), list=new Promise(r=>goList=r);
  await desktop.route('**/static/app/bundle.js',async r=>{await boot;return r.continue()});
  await desktop.route('**/api/v1/users/me',async r=>{await session;return r.continue()});
  await desktop.route('**/api/v1/documents?*',async r=>{
    await list;
    return r.fulfill({json:{items:[{owner_id:1,id:'doc',ext:'txt',title:'demo',size:8,url:'/fixture-file',created_at:'2026-12-01T12:00:00Z'}],total:1,next_cursor:null}});
  });
  await desktop.addInitScript(()=>{
    const request=window.fetch.bind(window);
    window.fetch=(url,options)=>{
      if(url!=='/fixture-file')return request(url,options);
      const headers={'Content-Type':'text/plain'};
      if (window.mode!=='unknown')headers['Content-Length']='8';
      if(window.mode==='encoded')headers['Content-Encoding']='gzip';
      const chunk=new TextEncoder().encode('test');
      return Promise.resolve(new Response(new ReadableStream({start(c){
        c.enqueue(chunk);
        window.finishDownload=()=>{if(window.mode!=='broken')c.enqueue(chunk);c.close()};
      }}),{headers}));
    };
  });
  await desktop.goto(origin+'/documents',{waitUntil:'commit'});
  await desktop.locator('.app-boot .sn-load[data-style=wave]').waitFor();goBoot();
  await desktop.locator('.session-card .sn-load[data-style=wave]').waitFor();goSession();
  await desktop.locator('.sn-page-loading .sn-load[data-style=wave]:visible').first().waitFor();goList();
  await desktop.locator('button.file-name').first().waitFor();
  for(const mode of ['known','unknown','encoded','broken']){
    await desktop.evaluate(value=>{window.mode=value},mode);
    await desktop.locator('button.file-name').first().click();
    const meter=desktop.locator('.sn-transfer-tray [role=progressbar]');
    await meter.locator('.sn-load[data-style=bar]').waitFor();
    const percent=mode==='known'||mode==='broken'?'50':null;
    assert.equal(await meter.getAttribute('aria-valuenow'),percent);
    if(mode==='known'&&shots)await desktop.locator('.sn-transfer-tray').screenshot({path:path.join(shots,'download.png')});
    const done=mode==='broken'?null:desktop.waitForEvent('download');
    await desktop.evaluate(()=>window.finishDownload());
    if(done)assert.equal((await done).suggestedFilename(),'demo.txt');
    else await desktop.locator('.sn-transfer-item[data-state=error]').waitFor();
    await meter.waitFor({state:'detached'});
  }
  console.log('PASS pre-bundle, session and section loader, 50% streaming download, unknown, compressed and truncated bodies');
  const product={id:25,seller_id:10000,title:'Test',price:1,stock:2,active:true,category:'Test',description:'demo',username:'tester'};
  let puts=0;
  await desktop.route('**/api/v1/market?*',r=>r.fulfill({json:{items:[product]}}));
  await desktop.route('**/api/v1/market/cart',r=>{
    if(r.request().method()==='PUT'){
      puts++;
      if(puts===1)return r.fulfill({status:422,json:{error:'stock'}});
    }
    return r.fulfill({json:{items:puts>1?[{...product,quantity:1}]:[]}});
  });
  await desktop.goto(origin+'/market');
  const add=desktop.getByRole('button',{name:'В корзину',exact:true});
  await add.waitFor();
  await desktop.evaluate(()=>{
    window.flights=0;
    new MutationObserver(records=>{
      for(const record of records)for(const n of record.addedNodes)if(n.classList?.contains('sn-cart-token'))window.flights++;
    }).observe(document.body,{childList:true});
  });
  await add.click();
  await desktop.locator('.discover .error,.discover [role=alert]').first().waitFor();
  assert.equal(await desktop.evaluate(()=>window.flights),0);
  await add.click();
  await desktop.waitForFunction(()=>window.flights===1);
  await desktop.getByText('Корзина · 1',{exact:true}).waitFor();
  await desktop.locator('.sn-cart-token').waitFor({state:'detached'});
  assert.equal(puts,2);
  console.log('PASS cart: no animation on rejection, one after server confirmation');
  const pics=[1,2,3].map(i=>({id:String(i),archived:false,url:'/img-'+i,thumb_url:'/img-'+i,description:'Photo '+i,created_at:'2026-12-01T12:00:00Z'}));
  for (const page of [desktop,phone]) {
  await page.route('**/api/v1/photos',r=>r.fulfill({json:{items:pics}}));
  await page.route('**/img-*',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="540" height="450"><rect width="540" height="450" fill="teal"/></svg>'}));
  await page.goto(origin+'/photos?photo=1');
  }
  await desktop.locator('.sn-gallery-center').waitFor();
  assert.equal(await desktop.locator('.sn-gallery-side').count(),2);
  await desktop.keyboard.press('ArrowRight');
  await desktop.locator('.sn-gallery-center[src="/img-2"]').waitFor();
  await desktop.waitForFunction(()=>document.querySelector('.sn-gallery-center').getAnimations().length>0);
  await desktop.emulateMedia({reducedMotion:'reduce'});
  await desktop.keyboard.press('ArrowLeft');
  await desktop.locator('.sn-gallery-center[src="/img-1"]').waitFor();
  assert.equal(await desktop.locator('.sn-gallery-center').evaluate(e=>e.getAnimations().length),0);
  const image=phone.locator('.sn-gallery-center');
  await image.waitFor();
  assert.equal(await image.getAttribute('data-swipe'),'true');
  const swipe=(dx,dy)=>image.evaluate((el,[dx,dy])=>{
    const touch=(x,y)=>new Touch({identifier:1,target:el,clientX:x,clientY:y});
    const p=touch(232,180),q=touch(232+dx,180+dy);
    el.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,touches:[p],changedTouches:[p]}));
    el.dispatchEvent(new TouchEvent('touchend',{bubbles:true,touches:[],changedTouches:[q]}));
  },[dx,dy]);
  await swipe(-140,5);
  await phone.locator('.sn-gallery-center[src="/img-2"]').waitFor();
  await swipe(-54,120);
  assert.equal(await image.getAttribute('src'),'/img-2');
  console.log('PASS library carousel, arrows, horizontal swipe, vertical gesture and reduced motion');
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
    const overflow=await desktop.locator('.animation-settings,.appearance-theme,.effect-card,.trail-setting,.theme-track,.social-effect,.motion-master').evaluateAll(nodes=>
     nodes.filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.className,e.scrollWidth,e.clientWidth]));
    assert.deepEqual(overflow,[],'overflow at '+width+' '+JSON.stringify(overflow));
  }
  await desktop.route('**/users/me/animations',r=>r.request().method()==='PATCH'?r.fulfill({status:503,json:{error:'retry'}}):r.continue());
  await option(desktop,'bookmark','glow').click();
  await desktop.locator('.effect-footer .effect-save').click();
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
  await verifySocial(browser,desktop,phone);
  await verifyMotion(desktop,phone);
  assert.deepEqual(errors,[]);
  console.log('PASS themes, responsive layout 320–1450, save failure and retry');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
