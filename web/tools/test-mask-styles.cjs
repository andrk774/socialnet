const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../static');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.BROWSER_PATH});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('https://masks.test/**',route=>{
   const url=new URL(route.request().url());
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles.css"><main style="max-width:640px;margin:auto;padding:12px"></main>'});
   const file=path.resolve(root,'.'+url.pathname);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
   return route.fulfill({path:file});
  });
  await page.goto('https://masks.test');
  const result=await page.evaluate(async()=>{
   const {maskCatalog}=await import('/app/mask-art.js');
   const {drawAtEyes}=await import('/app/mask-renderer.js');
   const {setMaskLook}=await import('/app/mask-style.js');
   const {FaceOverlay,liveKey}=await import('/app/face-overlay.js');
   const canvas=document.createElement('canvas');canvas.width=canvas.height=240;const c=canvas.getContext('2d');
   const all=new Set();let pairs=0;
   for(const style of ['volume','cartoon','natural']){
    setMaskLook(style);
    for(const [id]of maskCatalog){
     c.clearRect(0,0,240,240);c.save();c.translate(120,145);c.scale(100,100);drawAtEyes(c,id);c.restore();
     const pixels=c.getImageData(0,0,240,240).data;
     if(!pixels.some((v,i)=>i%4===3&&v))throw Error('empty '+id+'/'+style);
     // Ignore only the pirate's eye patch. Lenses may tint, but not hide, a pupil.
     const tinted=['glasses','neon','round','reef','heartlens','aviator','pixel','starframes','robot','pilot','vr','laser'];
     for(const x of [99,141]){
      if(id==='pirate'&&x===141)continue;
      const limit=tinted.includes(id)||(id==='radar'&&x===141)?190:8;
      const centre=c.getImageData(x-3,143,6,4).data;
      if(centre.some((v,i)=>i%4===3&&v>limit))throw Error('covered pupil '+id+'/'+style+' at '+x);
     }
     const data=canvas.toDataURL();if(all.has(data))throw Error('duplicate '+id+'/'+style);all.add(data);
     c.clearRect(0,0,240,240);const overlay=new FaceOverlay('',s=>{throw Error(s)});
     overlay.set(liveKey(id),true,.5,145/240,100/240);overlay.draw(c,{readyState:2,videoWidth:240});
     if(canvas.toDataURL()!==data)throw Error('camera/photo mismatch '+id+'/'+style);pairs++;
    }
   }
   const {h,render}=await import('/vendor/preact/index.js');const {StoryMaskEditor}=await import('/app/storymasks.js');
   c.fillStyle='#d8b6a2';c.fillRect(0,0,240,240);const blob=await new Promise(r=>canvas.toBlob(r));
   window.exported=null;window.exportChanges=0;
   render(h(StoryMaskEditor,{file:new File([blob],'portrait.png',{type:'image/png'}),onReady:f=>{window.exported=f;window.exportChanges++}}),document.querySelector('main'));
   return {renders:all.size,matchingCameraPhotoPairs:pairs};
  });
  assert.deepEqual(result,{renders:192,matchingCameraPhotoPairs:192});
  await page.getByRole('button',{name:'Категория · Звери',exact:true}).click();
  assert.equal(await page.locator('.story-mask-options button').count(),8);
  await page.getByRole('button',{name:'Лиса',exact:true}).click();
  await page.waitForFunction(()=>window.exported?.name==='story-mask.jpg');
  const exported=()=>page.evaluate(async()=>Array.from(new Uint8Array(await window.exported.arrayBuffer())).join(','));
  const before=await exported();
  await page.getByRole('button',{name:'Мультяшные',exact:true}).click();
  await page.waitForFunction(()=>window.exported?.name==='story-mask.jpg');
  assert.notEqual(await exported(),before,'style must affect the exported JPEG');
  assert.equal(await page.evaluate(()=>localStorage.getItem('socialnet.mask-look')),'cartoon');
  const imageBefore=await page.locator('.story-mask-options img').first().getAttribute('src');
  await page.getByRole('button',{name:'Объёмные',exact:true}).click();
  await page.waitForFunction(prev=>document.querySelector('.story-mask-options img').src!==prev,imageBefore);
  for(const width of [320,390,900]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'horizontal overflow '+width);
  }
  await page.getByLabel('Поиск маски').fill('олене');assert.equal(await page.locator('.story-mask-options button').count(),1);
  await page.getByLabel('Поиск маски').fill('zzzz');assert.equal(await page.locator('.story-mask-options button').count(),0);
  await page.getByLabel('Поиск маски').fill('');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>[...document.querySelectorAll('.story-mask-options img')].slice(0,6).every(img=>img.naturalWidth>0));
  if(process.env.QA_OUTPUT){fs.mkdirSync(process.env.QA_OUTPUT,{recursive:true});await page.screenshot({path:path.join(process.env.QA_OUTPUT,'mask-styles-mobile.png'),fullPage:true})}
  await page.getByRole('button',{name:'Без маски',exact:true}).click();
  await page.waitForFunction(()=>window.exported?.name==='portrait.png');
  await page.getByRole('button',{name:'Реалистичные',exact:true}).click();
  await page.reload();
  assert.equal(await page.evaluate(async()=>(await import('/app/mask-style.js')).getMaskLook()),'natural','look survives a page reload');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({...result,exportVerified:true,previewsVerified:true,widths:[320,390,900],errors},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
