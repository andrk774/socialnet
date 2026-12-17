const {chromium}=require('playwright'),assert=require('node:assert/strict');
const origin=process.argv[2],dir=process.env.EFFECT_SHOTS;
(async()=>{
assert.ok(origin.startsWith('http://127.0.0.1:'));
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
const page=await browser.newPage({locale:'ru-RU',serviceWorkers:'block'});
const errors=[];page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(6000);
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
await page.goto(origin+'/music');
const music=page.locator('.music-navigation nav'), more=music.locator('summary');
await music.waitFor();
assert.deepEqual(await music.locator(':scope > button').allTextContents(),['Главная','Моя музыка','Плейлисты']);
assert.equal(await more.innerText(),'Ещё');
await music.getByRole('button',{name:'Моя музыка',exact:true}).click();
await page.locator('.music-section-head h2').filter({hasText:'Моя музыка'}).waitFor();
await music.getByRole('button',{name:'Плейлисты',exact:true}).click();
await page.locator('.music-section-head h2').filter({hasText:'Мои плейлисты'}).waitFor();
await more.focus();
await page.keyboard.press('Enter');
await page.keyboard.press('Tab');
await page.keyboard.press('Escape');
assert.equal(await more.evaluate(e=>!e.parentElement.open&&document.activeElement===e),true);
for(const width of [1280,760,425,390,320]){
 await page.setViewportSize({width,height:820});
 await page.evaluate(dark=>document.documentElement.dataset.theme=dark?'dark':'light',width===390);
 await music.getByRole('button',{name:'Главная',exact:true}).click();
 await page.getByRole('heading',{name:'Собрано для вас'}).waitFor();
 await more.click();
 const list=music.locator('.music-more-list');
 await list.waitFor();
 if(dir)await page.screenshot({path:dir+'/music'+width+'.png'});
 assert.ok(await list.evaluate(el=>{
   const r=el.getBoundingClientRect();
   return r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1;
 }), 'music menu '+width);
 assert.ok(await music.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'music tabs '+width);
 await page.locator('.music-top').click({position:{x:5,y:6}});
 await list.waitFor({state:'hidden'});
 for(const [label,heading] of [['Радио','Радио по вашей музыке'],['Обновления','Новые записи подписок'],['Мой год в музыке','Мой год в музыке'],['Офлайн','Музыка офлайн']]){
   await more.click();
   await list.getByRole('button',{name:label,exact:true}).click();
   await list.waitFor({state:'hidden'});
   await page.getByRole('heading',{name:heading}).first().waitFor();
   if(label==='Обновления')await page.getByRole('heading',{name:'Моя афиша'}).waitFor();
   assert.ok(await music.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'selected '+label+' '+width);
 }
}
console.log('PASS: music navigation, year, radio, updates, offline, Escape and outside click');
assert.deepEqual(errors,[]);console.log('PASS: SocialNet desktop/mobile navigation and sections');
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
