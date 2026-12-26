const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.argv[2],dir=process.env.EFFECT_SHOTS;
(async()=>{
assert.ok(origin.startsWith('http://127.0.0.1:'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
const page=await browser.newPage({locale:'ru-RU',serviceWorkers:'block'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(6000);
await page.addInitScript(() => performance.setResourceTimingBufferSize(1500));
const login=await page.request.post(origin+'/api/v1/auth/login',{data:{email:'alice@example.com',password:'password-alice'}});
assert.equal(login.status(),200);
await page.route('**/api/v1/friends/suggestions',route=>route.fulfill({json:{items:[
 {id:501,username:'vasya',first_name:'Василий',last_name:'Александровский',mutual_count:3},
 {id:502,username:'inna',first_name:'Инна',last_name:'Орлова',mutual_count:1}
]}}));
for(const width of [1280,390,320]){
 await page.setViewportSize({width,height:820});
 for(const [name,route,sel] of [['calls','/calls','#call-query'],['friends','/friends','.friends-hub'],['settings','/settings?tab=general','#motion-search']]){
 await page.goto(origin+route);
 await page.locator('.shell').first().waitFor();
 await page.locator(sel).first().waitFor();
 await page.waitForTimeout(350);
 if(width===390)await page.evaluate(()=>{document.documentElement.dataset.theme='dark'});
 if(dir)await page.screenshot({path:dir+'/sn'+width+name+'.png'});
 if(name==='friends'){
   const input=page.locator('.friend-search input');
   await page.locator('.friend-inbox').waitFor();
   await page.locator('.friend-message').waitFor();
   await page.locator('.add-person').first().waitFor();
   await input.fill('nonexistent');
   await page.locator('.friend-message').waitFor({state:'detached'});
   await input.fill('@bob');
   assert.match(await page.locator('.friend-message').getAttribute('href'),/^\/im\/u\/\d+$/);
   await page.locator('.friend-search button').click();
   await page.locator('.friend-category').waitFor();
   await page.locator('.friend-search button').click();
   await page.locator('.friend-menu>summary').click();
   await page.locator('.friend-menu[open] .friend-remove').waitFor();
   await page.keyboard.press('Escape');
   await page.locator('.friend-menu[open]').waitFor({state:'detached'});
   await page.locator('.friend-inbox button').last().click();
   await page.locator('.friend-return').click();
   await page.locator('.friend-inbox').waitFor();
   if(width===320){
     await page.locator('.friend-request .primary').click();
     await page.locator('.friend-message').nth(1).waitFor();
     await page.locator('.friend-inbox').waitFor({state:'detached'});
   }
   await input.fill('test');
   await page.locator('.friend-find').click();
   await page.waitForURL('**/search?type=users&q=test');
 }
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),name+' '+width);
 }
 if(width<500){
 await page.locator('.tabbar button.tab').click();await page.locator('.more-sheet').waitFor();
 await page.waitForTimeout(350);if(dir)await page.screenshot({path:dir+'/sn'+width+'more.png'});
 const menu=page.locator('.section-lookup input');
 await menu.fill('zzzzz');
 await page.locator('.section-empty button').click();
 await menu.fill('Друзья');
 await page.locator('.more-sheet a[href="/friends"]').first().waitFor();
 await menu.fill('');
 await page.keyboard.press('Escape');await page.locator('.more-sheet').waitFor({state:'detached'});
 }
}
async function supplyAudio(page){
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
}
await supplyAudio(page);
await page.setViewportSize({width:1280,height:860});
await page.goto(origin+'/music');
const music=page.locator('.music-navigation nav'), more=music.locator('summary'), list=music.locator('.music-more-list');
const songs=page.locator('.song-columns'), banner=page.locator('.music-recap');
async function goTab(label){
 const item=music.getByRole('button',{name:label,exact:true});
 if(!await item.isVisible())await more.click();
 await item.click();
 await list.waitFor({state:'hidden'});
}
await music.waitFor();
assert.deepEqual(await music.locator(':scope > button').allTextContents(),['Главная','Моя музыка','Обзор','Радио','Обновления']);
await page.locator('.library-song').nth(11).waitFor();
assert.equal(await page.locator('.library-song .profile-track-explicit').count(),2);
await page.waitForFunction(()=>performance.getEntriesByType('resource').some(e=>e.name.includes('music-winter.webp')&&e.decodedBodySize>0));
for(const width of [1280,920,760,600,425,390,320]){
 await page.setViewportSize({width,height:860});
 await page.evaluate(dark=>document.documentElement.dataset.theme=dark?'dark':'light',width===390);
 await page.mouse.move(0,0);
 await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
 await page.waitForTimeout(180);
 if(dir)await page.screenshot({path:dir+'/home'+width+'.png'});
 const metrics=await page.evaluate(()=>{
   const nav=document.querySelector('.music-navigation'), screen=document.documentElement;
   const boxes=Array.from(document.querySelectorAll('.library-song')).map(el=>el.getBoundingClientRect());
   return {width:screen.scrollWidth-screen.clientWidth,overflow:nav.scrollWidth-nav.clientWidth,offset:boxes[3].x-boxes[0].x,lines:boxes[2].y-boxes[0].y};
 });
 assert.ok(metrics.width<2&&metrics.overflow<2&&metrics.offset>200&&metrics.lines===104,JSON.stringify([width,metrics]));
 await more.click();
 await list.waitFor();
 assert.ok(await list.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1;
 }), 'music menu '+width);
 await page.locator('.music-top').click({position:{x:5,y:6}});
 await list.waitFor({state:'hidden'});
 if(![1280,390,320].includes(width))continue;
 for(const [label,heading] of [['Моя музыка','Моя музыка'],['Плейлисты','Мои плейлисты'],['Обзор','Моя волна'],['Радио','Радио по вашей музыке'],['Обновления','Новые записи подписок'],['Музыкальный профиль','Мой год в музыке'],['Офлайн','Музыка офлайн']]){
   await goTab(label);
   await page.getByRole('heading',{name:heading,exact:label!=='Офлайн'}).first().waitFor();
   if(label==='Обновления')await page.getByRole('heading',{name:'Моя афиша'}).waitFor();
   assert.ok(await music.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'selected '+label+' '+width);
 }
 await goTab('Главная');
 await page.getByRole('heading',{name:'Собрано для вас'}).waitFor();
}
await page.setViewportSize({width:1280,height:860});
await more.focus();
await page.keyboard.press('Enter');
await page.keyboard.press('Tab');
await page.keyboard.press('Escape');
assert.equal(await more.evaluate(e=>!e.parentElement.open&&document.activeElement===e),true);
await more.click();await list.locator('.listen-together').click();
await page.getByText('Музыка вместе',{exact:true}).first().waitFor();
await page.keyboard.press('Escape');
await banner.locator('.recap-open').click();
await page.getByRole('heading',{name:'Мой год в музыке'}).waitFor();
await goTab('Главная');
await banner.locator('.recap-close').click();
await page.reload();
await songs.waitFor();assert.equal(await banner.count(),0);
await page.locator('.mix-settings').click();
await page.getByRole('button',{name:'По списку',exact:true}).click();
await page.getByRole('button',{name:'Применить',exact:true}).click();
await page.locator('.music-mix p').filter({hasText:'по порядку'}).first().waitFor();
await songs.hover();
await page.locator('.song-next').click();
await page.waitForFunction(()=>document.querySelector('.song-columns').scrollLeft>100);
await page.locator('.song-prev').click();
await page.waitForFunction(()=>document.querySelector('.song-columns').scrollLeft<2);
const first=page.locator('.library-song').first();
await first.hover();await first.locator('.song-menu').click();
await page.locator('.song-dialog[open]').getByText('Добавить в плейлист',{exact:true}).click();
await page.getByRole('dialog',{name:'Добавление в плейлист'}).waitFor();
await page.keyboard.press('Escape');
await page.locator('.home-tracks .shelf-all').click();
await page.getByRole('heading',{name:'Моя музыка',exact:true}).waitFor();
await goTab('Главная');
const input=page.locator('.music-search input');
await input.fill("Tell Me");
await page.locator('.music-track-title strong').filter({hasText:'Tell Me Why'}).first().waitFor();
await input.fill("");
await page.locator('.mix-play').click();
await page.locator('.header-player button[title=Пауза]').waitFor();
await page.locator('.header-player button[title=Пауза]').click();
await first.locator('.song-cover').click();
await page.locator('.header-player-title').getByText("Баланс",{exact:true}).waitFor();
const phone=await browser.newPage({viewport:{width:360,height:860},hasTouch:true,isMobile:true,serviceWorkers:'block'});
phone.setDefaultTimeout(6000);
const phoneLogin=await phone.request.post(origin+'/api/v1/auth/login',{data:{email:'alice@example.com',password:'password-alice'}});
assert.equal(phoneLogin.status(),200);
await supplyAudio(phone);
await phone.goto(origin+'/music');
await phone.locator('.library-song').nth(2).waitFor();
if(dir)await phone.screenshot({path:dir+'/touch.png'});
await phone.locator('.song-menu').first().tap();
await phone.locator('.song-dialog[open] .music-dialog-close').tap();
await phone.locator('.music-tools [title="Создать плейлист"]').tap();
await phone.getByRole("dialog",{name:"Создание плейлиста"}).waitFor();
await phone.keyboard.press('Escape');
await phone.locator('.music-search input').fill("Tell Me");
await phone.locator('.music-track-title strong').filter({hasText:'Tell Me Why'}).first().waitFor();
await phone.close();
console.log('PASS: music home, recap, mix, tracks, queue, search, tabs, desktop/mobile, menu and devices');
assert.deepEqual(errors,[]);console.log('PASS: SocialNet desktop/mobile navigation and sections');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
