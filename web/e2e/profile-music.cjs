const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const origin = process.argv[2], dir = process.env.EFFECT_SHOTS;
assert.equal(new URL(origin).hostname,'127.0.0.1');

async function loadProfile(browser, touch) {
 const page=await browser.newPage({viewport:{width:touch?360:1440,height:920},hasTouch:touch,serviceWorkers:'block'});
 page.setDefaultTimeout(6000);
 const res=await page.request.post(origin+'/api/v1/auth/login',{data:{email:'melody@example.com',password:'password-melody'}});
 assert.equal(res.status(),200);
 await page.route('**/audio-covers/**',route=>{
  const n=Number(new URL(route.request().url()).pathname.slice(-5,-4));
  const color=['#405552','#683731','#cc431e','#cc431e','#672fa8','#bd8611'][n]||'#14553d';
  return route.fulfill({contentType:'image/svg+xml',body:'<svg width="80" height="80" xmlns="http://www.w3.org/2000/svg"><rect width="80" height="80" fill="'+color+'"/><circle cx="40" cy="40" r="27" fill="#181821"/><circle cx="40" cy="40" r="10" fill="'+color+'"/></svg>'});
 });
 // Local silent WAV makes playback and seeking independent of external audio files.
 const size=8000*2*24, wav=Buffer.alloc(44+size);
 wav.write('RIFF'); wav.writeUInt32LE(size+36,4); wav.write('WAVEfmt ',8);
 wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
 wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28);
 wav.writeUInt16LE(2,32); wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(size,40);
 await page.route('**/audio/**',route=>{
  const range=route.request().headers().range?.match(/bytes=(\d+)-/);
  const offset=Number(range?.[1]||0);
  return route.fulfill({status:range?206:200,contentType:'audio/wav',body:wav.subarray(offset),
   headers:{'Accept-Ranges':'bytes',...(range?{'Content-Range':'bytes '+offset+'-'+(wav.length-1)+'/'+wav.length}:{})}});
 });
 await page.goto(origin+'/u/melody');
 await page.locator('.profile-track').nth(3).waitFor();
 return page;
}

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
 try {
  const touch=await loadProfile(browser,true);
  const mobileMore=touch.locator('.profile-track-more').first();
  assert.equal(await mobileMore.evaluate(e=>getComputedStyle(e.parentElement).opacity),'1');
  await mobileMore.tap();
  await touch.getByRole('button',{name:'Убрать из моей музыки',exact:true}).tap();
  await touch.getByRole('button',{name:'Отмена',exact:true}).tap();
  await touch.locator(".profile-sidebar-toggle").tap();
  await touch.locator(".profile-subscription").first().waitFor();
  await touch.locator(".profile-gift-button").tap();
  await touch.locator(".profile-gifts-dialog[open]").getByText("С праздником").first().waitFor();
  await touch.locator(".profile-gifts-dialog .music-dialog-close").tap();
  await touch.close();

  const page=await loadProfile(browser,false);
  const rows=page.locator('.profile-track'),first=rows.first(),grid=page.locator('.profile-media-items.music');
  await page.locator('.profile-album').nth(5).waitFor();
  await page.locator('.profile-subscription').first().waitFor();
  await page.locator('.profile-faces').first().waitFor();
  await page.locator('.profile-gift-row svg').nth(2).waitFor();
  assert.equal(await page.locator('.profile-gift-button .profile-side-title span').innerText(),'4');
  assert.equal(await page.locator('.profile-faces a').count(),8);
  assert.equal(await page.locator('.profile-subscription strong').innerText(),'Меломаны');
  assert.equal(await rows.count(),4);
  assert.equal(await grid.locator('.profile-track-explicit').count(),2);
  for(const [width,columns] of [[1440,2],[1280,2],[910,2],[390,1],[320,1]]){
   await page.setViewportSize({width,height:920});
   await page.evaluate(dark=>{document.documentElement.dataset.theme=dark?'dark':'light'},width===390);
   await grid.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
   if(dir&&[1440,390].includes(width)){
    await page.locator(".profile-media").evaluate(e=>window.scrollTo({top:window.scrollY+e.getBoundingClientRect().top-70,behavior:"instant"}));
    await page.screenshot({path:dir+"/profile"+width+".png"});
   }
   const overflow = await page.locator(".profile-media-tabs").evaluate(el=>el.scrollWidth-el.clientWidth);
   assert.ok(overflow<2,"tabs overflow "+overflow+" width "+width);
   await first.hover();
   const boxes=await rows.evaluateAll(els=>els.map(e=>{const {x,y,width,height}=e.getBoundingClientRect();return {x,y,width,height,overflow:e.scrollWidth-e.clientWidth}}));
   assert.equal(new Set(boxes.map(b=>Math.round(b.x))).size,columns,JSON.stringify(boxes));
   assert.ok(boxes.every(b=>b.height<=55&&b.overflow<=1&&b.x+b.width<=width+1),JSON.stringify(boxes));
   assert.equal(await first.locator('.profile-track-duration').isVisible(),false);
   assert.ok(await rows.nth(1).locator('.profile-track-duration').isVisible());
   if(dir)await grid.screenshot({path:dir+"/tracks"+width+".png"});
  }
  await page.setViewportSize({width:1280,height:920});
  await first.hover();
  await first.locator('.profile-track-more').click();
  const dialog=page.locator('.profile-track dialog[open]');
  await dialog.getByText('Микс по треку',{exact:true}).waitFor();
  await dialog.getByText('Добавить в плейлист',{exact:true}).click();
  await dialog.getByText('Вечер',{exact:true}).click();
  await first.getByText('Добавлено в плейлист').waitFor();
  await page.locator('.profile-album').filter({hasText:'Вечер'}).locator('.profile-album-count[aria-label="Треков: 1"]').waitFor({state:"attached"});
  assert.ok((await first.boundingBox()).height<=55);
  const second=rows.nth(1);
  await second.locator('.profile-track-play').click();
  await second.locator('input[type=range]').waitFor();
  await second.locator('.profile-track-play[aria-label^="Пауза"]').waitFor();
  await second.locator('.profile-track-play').click();
  await second.locator('.profile-track-play[aria-label^="Слушать"]').waitFor();
  await second.locator('input[type=range]').press('Home');
  await second.locator('input[type=range]').press('ArrowRight');
  await page.waitForFunction(()=>Number(document.querySelector('.profile-track-progress input')?.value)>=1);
  if(dir)await grid.screenshot({path:dir+'/playing.png'});
  assert.ok((await second.boundingBox()).height<=55);
  await second.locator('.profile-track-more').focus();
  await page.keyboard.press('Enter');
  await dialog.getByText('Воспроизвести следующим',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await first.hover();
  await first.locator('.profile-track-remove').click();
  await dialog.getByRole('button',{name:'Отмена'}).click();
  await first.hover();
  await first.locator('.profile-track-remove').click();
  await dialog.getByRole('button',{name:'Убрать',exact:true}).click();
  await grid.locator('strong').filter({hasText:'Длинное название'}).waitFor();
  assert.equal(await grid.getByText('Баланс',{exact:true}).count(),0);
  const wall=page.locator('.profile-wall');
  await wall.locator('.profile-new-post').click();
  const draft=wall.locator('#composer-text');
  await draft.fill('Личный черновик');
  await wall.locator('.profile-new-post').click();
  assert.equal(await draft.isVisible(),false);
  await wall.locator('.profile-new-post').click();
  assert.equal(await draft.inputValue(),'Личный черновик');
  await wall.locator('.profile-new-post').click();
  await wall.getByRole('button',{name:'Мои посты'}).click();
  await wall.getByText('Тестовая запись').first().waitFor();
  await wall.locator('.profile-wall-search').click();
  const search=wall.locator('input[type=search]');
  await search.fill("пусто");
  await wall.getByText("Записи не найдены").waitFor();
  await search.fill("запись");
  await wall.getByText("Тестовая запись").first().waitFor();
  await search.press('Escape');
  await wall.getByRole('button',{name:'Главная',exact:true}).click();
  await wall.locator('.post-tools button').nth(2).click();
  await wall.locator('.post-extras').getByText("Закрепить публикацию").waitFor();
  await page.locator('.profile-shelf-arrow.right').click();
  await page.waitForFunction(()=>document.querySelector('.profile-shelf-scroll').scrollLeft>12);
  await page.locator('.profile-shelf-arrow.left').click();
  await page.waitForFunction(()=>document.querySelector('.profile-shelf-scroll').scrollLeft<2);
  const album=page.locator('.profile-album').first();
  await album.hover();
  await album.locator('.profile-album-play').click();
  await page.locator(".header-player-title").getByText("Где-то далеко",{exact:true}).waitFor();
  await page.locator(".header-player button[title=Пауза]").waitFor();
  await album.locator('.profile-album-title').click();
  await page.getByRole('heading',{name:'Избранное',exact:true}).waitFor();
  await page.goBack();
  await page.locator('.profile-year-link').click();
  await page.getByRole('heading',{name:'Мой год в музыке'}).waitFor();
  await page.goBack();
  await page.locator('.profile-create [aria-label="Создать клип"]').click();
  await page.locator('.clip-workshop[open]').waitFor();
  await page.goBack();
  await page.locator('.profile-create [aria-label="Написать статью"]').click();
  await page.getByPlaceholder('Три дня на Таганае').waitFor();
  await page.goBack();
  await page.locator('.profile-media-all').click();
  await page.getByRole('heading',{name:'Моя музыка'}).first().waitFor();
  console.log("PASS profile sidebar, privacy, gifts, editor, wall search, album playback and navigation");
  console.log('PASS profile grid, cover controls, touchscreen, compact seek bar, playlist, keyboard, cancel and confirmed removal');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
