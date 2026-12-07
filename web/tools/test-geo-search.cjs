const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),origin='https://social.test';
const tile='<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#e8eee5"/><path d="M0 80L256 30M80 0L100 256M0 220L256 150" stroke="#fff" stroke-width="12"/><path d="M170 0Q100 130 230 256" stroke="#b7dce6" stroke-width="35" fill="none"/></svg>';
const author={id:1,username:'anna',first_name:'Анна',last_name:'',avatar_url:null};
const hit=(id,photo=true)=>({id:String(id),kind:photo?'photo':'post',post_id:id,author,text:photo?'Прогулка у воды #лето':'Новое место для прогулки. Здесь тихо даже в выходные.',location:{lat:55.75+id*.001,lon:37.61,name:'Набережная'},distance_m:120+id*100,created_at:'2026-12-07T08:00:00Z',...(photo?{photo:{id:String(id),url:'/sample.svg',thumb_url:'/sample.svg'}}:{})});
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1440,390])for(const theme of ['light','dark']){
   const context=await browser.newContext({viewport:{width,height:1000},timezoneId:'Asia/Yekaterinburg',isMobile:width<500,hasTouch:width<500});
   const requests=[],errors=[];let mode='normal',mapEnabled=true;
   await context.route('**/*',async route=>{
    const u=new URL(route.request().url());const send=(body,type='application/json',status=200)=>route.fulfill({status,body:typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body),contentType:type});
    if(u.pathname==='/api/v1/client-config')return send({map:{enabled:mapEnabled,tiles:origin+'/tiles/{z}/{x}/{y}.svg',attribution:'Test map',max_zoom:18}});
    if(u.pathname==='/api/v1/search/geo'){
     requests.push(u);const requestMode=mode;
     if(requestMode==='delayed')await new Promise(r=>setTimeout(r,500));
     if(requestMode==='error')return send({error:{code:'test_error',message:'Поиск временно недоступен'}},'application/json',503);
     if(requestMode==='empty')return send({items:[],next_offset:null});
     return send(u.searchParams.get('offset')==='30'?{items:[hit(1),hit(3)],next_offset:null}:{items:[hit(1),hit(2,false)],next_offset:30});
    }
    if(u.pathname.startsWith('/tiles/')||u.pathname==='/sample.svg')return send(tile,'image/svg+xml');
    if(u.pathname.startsWith('/api/v1/'))return send({items:[],next_cursor:null});
    if(u.pathname.startsWith('/static/')){
     const file=path.resolve(root,'.'+u.pathname.slice(7));if(!file.startsWith(root+path.sep))return route.abort();
     try{return send(fs.readFileSync(file),file.endsWith('.css')?'text/css':'text/javascript')}catch{return send('','text/plain',404)}
    }
    return send(`<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/vendor/leaflet/leaflet.css"><style>#mount{max-width:1140px;margin:auto;padding:16px}@media(max-width:500px){#mount{padding:8px}}</style><div id="mount"></div>`,'text/html');
   });
   const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
   async function open(){
    await page.goto(origin+'/search/geo');await page.evaluate(async theme=>{document.documentElement.dataset.theme=theme;const {h,render}=await import('/static/vendor/preact/index.js');const {GeoSearchPage}=await import('/static/app/geosearch.js');render(h(GeoSearchPage),document.getElementById('mount'))},theme);
    await page.getByRole('heading',{name:'Истории рядом'}).waitFor();
   }
   await open();assert.equal(requests.length,0);assert.equal(await page.getByRole('button',{name:'Найти на карте'}).isDisabled(),true);
   await page.locator('.leaflet-container').waitFor();await page.locator('.geo-map').click({position:{x:130,y:160}});
   await page.getByLabel('Широта',{exact:true}).fill('55.75');await page.getByLabel('Долгота',{exact:true}).fill('37.61');await page.getByLabel('Радиус',{exact:true}).focus();
   await page.locator('input[type=date]').nth(0).fill('2026-12-07');await page.locator('input[type=date]').nth(1).fill('2026-12-07');
   await page.getByRole('button',{name:'Найти на карте'}).click();await page.locator('.geo-result').first().waitFor();
   let params=requests.at(-1).searchParams;assert.equal(params.get('lat'),'55.75');assert.equal(params.get('lon'),'37.61');assert.equal(params.get('from'),'2026-12-06T19:00:00.000Z');assert.equal(params.get('until'),'2026-12-07T19:00:00.000Z');
   assert.equal(await page.locator('.geo-result').count(),2);assert.equal(await page.locator('.geo-result-cover').first().getAttribute('href'),'/p/1');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow');
   if(process.env.SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.SCREENSHOT_DIR,`geo-${width}-${theme}.png`),fullPage:true});
   await page.getByRole('button',{name:'Показать ещё'}).click();await page.waitForFunction(()=>document.querySelectorAll('.geo-result').length===3);assert.equal(requests.at(-1).searchParams.get('offset'),'30');
   await page.getByRole('button',{name:'Фотографии',exact:true}).click();await page.getByLabel('Сортировка',{exact:true}).selectOption('distance');await page.getByRole('button',{name:'Найти на карте'}).click();await page.locator('.geo-result').first().waitFor();
   params=requests.at(-1).searchParams;assert.equal(params.get('kind'),'photos');assert.equal(params.get('sort'),'distance');assert.equal(params.get('offset'),'0');
   mode='delayed';await page.getByLabel('Слова или хештег').fill('old');await page.getByRole('button',{name:'Найти на карте'}).click();await page.getByLabel('Слова или хештег').fill('new');await page.waitForTimeout(650);assert.equal(await page.locator('.geo-result').count(),0,'stale response');
   mode='empty';await page.getByRole('button',{name:'Найти на карте'}).click();await page.getByText('В этой области ничего не найдено.',{exact:false}).waitFor();
   mode='error';await page.getByRole('button',{name:'Найти на карте'}).click();await page.locator('.geo-filters .error').waitFor();
   mapEnabled=false;await open();await page.getByText('Карта отключена.',{exact:false}).waitFor();
   await page.getByLabel('Широта',{exact:true}).fill('0');await page.getByLabel('Долгота',{exact:true}).fill('0');await page.getByLabel('Радиус',{exact:true}).focus();assert.equal(await page.getByRole('button',{name:'Найти на карте'}).isEnabled(),true);
   // Picker is usable without the map provider; invalid coordinates cannot save.
   await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {LocationPicker}=await import('/static/app/geopicker.js');window.saved='unset';render(h(LocationPicker,{hint:'Только для аудитории записи.',onClose:()=>{},onSave:async value=>{window.saved=value}}),document.getElementById('mount'))});
   const picker=page.getByRole('dialog',{name:'Место на карте'});await picker.waitFor();await picker.getByLabel('Широта',{exact:true}).fill('55');await picker.getByLabel('Долгота',{exact:true}).fill('40');await picker.getByRole('heading').click();await picker.getByLabel('Название места').fill('Парк');
   await picker.getByLabel('Широта',{exact:true}).fill('999');await picker.getByRole('button',{name:'Сохранить место'}).click();assert.equal(await page.evaluate(()=>window.saved),'unset');
   await picker.getByLabel('Широта',{exact:true}).fill('55');await picker.getByLabel('Название места').fill('Парк');await picker.getByRole('button',{name:'Сохранить место'}).click();await page.waitForFunction(()=>window.saved!=='unset');assert.deepEqual(await page.evaluate(()=>window.saved),{lat:55,lon:40,name:'Парк'});
   assert.deepEqual(errors,[]);await context.close();
  }
  console.log('PASS geo search: desktop/mobile, light/dark, map point, inclusive local dates, pagination, filters, stale response, empty/error, disabled map fallback and coordinate validation');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
