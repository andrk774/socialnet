const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const html='<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link href="/static/styles.css" rel="stylesheet"><main id="test"></main><script type="module">'+
 "import {h,render} from '/static/vendor/preact/index.js';import {Comments} from '/static/app/posts.js';render(h(Comments,{post:{id:123,comments_count:0},onCount:()=>{}}),document.querySelector('#test'));</script>";
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 try{
  for(const width of [320,390,1024]){
   const page=await browser.newPage({viewport:{width,height:760}}),errors=[],sent=[],saved=[];
   let images=true,uploads=0,generated=0;
   page.setDefaultTimeout(6000);
   page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()),p=url.pathname;
    if(url.origin!=='https://fixture.test')return route.abort();
    if(p==='/')return route.fulfill({contentType:'text/html;charset=utf-8',body:html});
    if(p.startsWith('/static/')){
     const file=path.resolve(root,p.slice(8));
     if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
     return route.fulfill({status:404});
    }
    if(p==='/photo.png')return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ioAAAAASUVORK5CYII=','base64')});
    const photo={url:'/photo.png',thumb_url:'/photo.png'};
    let json={items:[],next_cursor:null};
    if(p.endsWith('/ai/status'))json={images,image_references:true};
    if(p.endsWith('/media')){
     const bytes=req.postDataBuffer();
     assert(bytes.includes(Buffer.from('name="purpose"\r\n\r\nsticker')));
     const pos=bytes.indexOf(Buffer.from('89504e470d0a1a0a','hex'));
     assert(pos>0);assert.equal(bytes.readUInt32BE(pos+16),512);assert.equal(bytes.readUInt32BE(pos+20),512);
     json={...photo,id:'local'};uploads++;
    }
    if(p.endsWith('/ai/generate')){
     assert.deepEqual(req.postDataJSON(),{kind:'image',prompt:'котик'});generated++;
     json={...photo,id:'ai'};
    }
    if(p.endsWith('/stickers')){
     if(req.method()==='POST')saved.push({...photo,...req.postDataJSON()});
     json={items:saved};
    }
    if(p.endsWith('/comments')&&req.method()==='POST')sent.push(req.postDataJSON());
    return route.fulfill({json});
   });
   await page.goto('https://fixture.test/');
   const click=name=>page.getByRole('button',{name,exact:true}).click();
   const fits=async()=>assert(await page.locator('.comment-attachment-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),'Overflow at '+width);
   await click('Стикеры');await fits();
   await click('Создать стикер');await page.locator('.comment-maker input').fill('Привет, мир!');
   await click('🚀');await click('Мятный');await fits();
   await click('Добавить в мои стикеры');await click('Прикрепить к комментарию');
   assert.equal(sent.length,0);assert.equal(uploads,1);
   await click('Убрать стикер');assert(await page.locator('.comment-form button.primary').isDisabled());
   await click('Стикеры');await click('Мои стикеры');await click('Привет, мир!');await click('Отправить');
   await page.waitForFunction(()=>document.querySelector('.comment-form .primary').disabled&&!document.querySelector('.comment-draft img'));
   assert.deepEqual(sent[0].photo_ids,['local']);assert.equal(sent[0].sticker,'');
   await click('Стикеры');await click('Стикер с ИИ');await click('По описанию');
   await page.locator('.graffiti-description textarea').fill('котик');await fits();
   await click('Создать с ИИ');await click('Прикрепить к комментарию');
   assert.equal(sent.length,1);assert.equal(generated,1);assert.equal(saved.length,2);
   await click('Отправить');await page.waitForFunction(()=>!document.querySelector('.comment-draft img'));
   assert.deepEqual(sent[1].photo_ids,['ai']);
   images=false;await click('Стикеры');await click('Стикер с ИИ');
   await page.getByText('Генерация с ИИ недоступна.',{exact:false}).waitFor();
   await click('Готовые');await click('Привет!');await click('Отправить');
   await page.waitForFunction(()=>!document.querySelector('.comment-draft .comment-sticker'));
   assert.equal(sent[2].sticker,'hello');assert.deepEqual(sent[2].photo_ids,[]);
   assert.deepEqual(errors,[]);await page.close();
   console.log('PASS comment stickers, mock API, width '+width);
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
