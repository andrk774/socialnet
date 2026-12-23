// Browser component tests. Expose private components only in the in-memory fixture.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const local='https://qa.invalid';
async function run(){
 const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||undefined,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.origin!==local)return r.abort();
   if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main></main>'});
   if(url.pathname.startsWith('/api/v1/')){
    const video={id:'v1',status:'ready',title:'Рассвет',duration_sec:38,mp4_url:'/mock.mp4',owner_id:5};
    if(url.pathname==='/api/v1/users/5/videos')return r.fulfill({json:{items:[video]}});
    if(url.pathname==='/api/v1/clips'){
     const items=[1,2].map(id=>({id,text:'Берег озера',author:{id,username:'author'+id,first_name:'Автор',last_name:String(id)},
      created_at:'2026-12-01T00:00:00Z',audience:'everyone',likes_count:0,comments_count:0,photos:[],tracks:[],
      videos:[{...video,id:'v'+id,title:id===1?'Прогулка':'Вечер'}]}));
     return r.fulfill({json:{items:[items[0],...items],next_cursor:null}});
    }
    return r.fulfill({json:{items:[],next_cursor:null}});
   }
   if(url.pathname==='/entry.css')return r.fulfill({path:path.join(root,'entry.css')});
   const file=path.resolve(root,'.'+url.pathname);
   if(!file.startsWith(root+path.sep)||!file.endsWith('.js')||!fs.existsSync(file))return r.abort();
   const fixture={'/app/studio.js':'TrialComparison','/app/appdirectory.js':'DirectoryBots','/app/monetization.js':'saveRevenue'}[url.pathname];
   const body=fs.readFileSync(file,'utf8')+(fixture?'\nexport { '+fixture+' };':'');
   return r.fulfill({contentType:'application/javascript',body});
  });
  await page.goto(local);
  const list=await page.evaluate(async()=>{
   const {similarClips}=await import('/app/clipranking.js');
   const current={author:1,key:'0',description:'Рассвет на озере. Клип'};
   return similarClips(current,[current,{author:2,key:'1',description:'Рассвет на озере'},
    {author:2,key:'2',description:'рассвет'},{author:3,key:'3',description:'Клип https://host/озере'},
    {author:4,key:'4',description:'РАССВЕТ над морем'}]).map(x=>[x.key,x.shared]);
  });
  assert.deepEqual(list,[['1',['рассвет','озере']],['4',['рассвет']]]);
  await page.evaluate(async()=>{
   const {h,render}=await import('/vendor/preact/index.js');
   window.mount=(c,props={})=>render(h(c,props),document.querySelector('main'));
   const {StoryMaskEditor}=await import('/app/storymasks.js');
   const canvas=document.createElement('canvas');canvas.width=400;canvas.height=300;
   const blob=await new Promise(resolve=>canvas.toBlob(resolve));
   window.FaceDetector=class{async detect(){return [{boundingBox:new DOMRect(10,10,30,40)},{boundingBox:new DOMRect(220,80,120,130)}]}};
   mount(StoryMaskEditor,{file:new File([blob],'test.png',{type:'image/png'}),onReady:f=>window.output=f});
  });
  for(const mask of ['Лиса','Сияние','Неон']){
   await page.getByRole('button',{name:mask,exact:true}).click();
   await page.getByRole('button',{name:/На лицо/}).click();
   await page.getByText(/Маска установлена/).waitFor();
   assert.equal(await page.getByLabel('По горизонтали',{exact:true}).inputValue(),'70');
   await page.waitForFunction(()=>window.output?.size>0&&window.output?.name!=='test.png');
  }
  await page.evaluate(async()=>{
   const {TrialComparison}=await import('/app/studio.js');
   const row={likes:1,comments:1,shares:3,reach:50,clips:[{}]};
   mount(TrialComparison,{rows:[{...row,id:1},{...row,id:2,trial:true,reach:25},{...row,id:3,trial:true,reach:0}]});
  });
  assert.match(await page.locator('.sn-trial-comparison').innerText(),/опубликованных клипов · 10/);
  assert.deepEqual(await page.locator('.sn-trial-comparison strong').allTextContents(),['20','—']);
  await page.evaluate(async()=>{
   const {TopicMix}=await import('/app/topicmix.js');
   const first={id:1,text:'#Рассвет',audience:'everyone',tracks:[],videos:[],photos:[]};
   const second={...first,id:2,text:'Утренняя прогулка #рассвет',tracks:[{}]};
   const third={...first,id:3,videos:[{}]};
   window.topic=(extra=[])=>mount(TopicMix,{items:[first,second,{...third,id:1},{...third,audience:'friends'},{...third,studio:{trial:'active'}},...extra]});
   window.good=third;
   topic();
  });
  assert.equal(await page.locator('.topic-mix').count(),0);
  await page.evaluate(()=>topic([good]));
  assert.deepEqual(await page.locator('.topic-mix a').evaluateAll(els=>els.map(e=>e.pathname)),['/p/1','/p/2','/p/3']);
  await page.evaluate(()=>topic());
  assert.equal(await page.locator('.topic-mix').count(),0);
  await page.evaluate(async()=>{
    const {setMe}=await import('/app/session.js');setMe({id:5,first_name:'Тест',username:'tester'});
    mount((await import('/app/clipeditor.js')).ClipEditor,{userId:5});
  });
  await page.locator('.clip-workshop summary').click();
  await page.getByLabel('Основное видео').selectOption('v1');
  await page.getByRole('button',{name:'15 с',exact:true}).click();
  assert.equal(await page.getByLabel('Конец, с').inputValue(),'15');
  assert.ok(await page.getByRole('button',{name:'60 с',exact:true}).isDisabled());
  await page.addStyleTag({url:'/entry.css'});
  await page.evaluate(async()=>mount((await import('/app/clips.js')).ClipsPage));
  await page.locator('[data-clip="1:v1"]').waitFor();
  assert.equal(await page.locator('[data-clip]').count(),2);
  const more=page.getByLabel('Ещё действия с клипом');
  await more.click();
  await page.locator('.clips-related button').filter({hasText:'Вечер'}).click();
  await page.waitForFunction(()=>{
   const feed=document.querySelector('.clips-feed'),next=feed.querySelector('[data-clip="2:v2"]');
   return Math.abs(next.getBoundingClientRect().top-feed.getBoundingClientRect().top)<2&&next.querySelector('video').preload==='auto';
  });
  await more.click();
  await page.getByRole('button',{name:'На весь экран',exact:true}).click();
  await page.waitForFunction(()=>document.fullscreenElement?.classList.contains('clips-workspace'));
  await more.click();
  await page.getByRole('button',{name:'Свернуть экран'}).click();
  await page.waitForFunction(()=>!document.fullscreenElement);
  await page.getByLabel('Не интересно',{exact:true}).click();
  await page.waitForFunction(()=>document.querySelectorAll('[data-clip]').length===1);
  await more.click();
  assert.equal(await page.locator('.clips-related').count(),0);
  const csv=await page.evaluate(async()=>{
   const {saveRevenue}=await import('/app/monetization.js');
   let saved=null,refused=false;
   const click=HTMLAnchorElement.prototype.click;
   try{
    HTMLAnchorElement.prototype.click=function(){saved=this.href};
    window.alert=()=>refused=true;
    const good={day:'2026-12-01',net:1500,orders:2,person:'never-export'};
    saveRevenue([{...good,day:'=1+1'}]);
    if(!refused||saved)throw Error('Invalid day was accepted');
    saveRevenue([good]);
    return await (await fetch(saved)).text();
   }finally{HTMLAnchorElement.prototype.click=click}
  });
  assert.equal(csv.split('\r\n')[1],'2026-12-01;1500;2');assert.ok(!csv.includes('never-export'));
  await page.evaluate(async()=>mount((await import('/app/appdirectory.js')).DirectoryBots));
  await page.getByText('Служебные боты Mango').click();
  await page.getByLabel('Найти помощника').fill('музыка');
  await page.locator('.directory-bots button').click();
  assert.equal(await page.locator('dialog iframe').getAttribute('src'),'https://mangoecosystem.ru/bots/panel#music');
  assert.deepEqual(errors,[]);
  console.log('PASS public mixed formats, quick edit, fullscreen, deduplication, skip, similar clips, mask positioning and photo output, trial metrics, revenue CSV, bot directory');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
