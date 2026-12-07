// Real browser editor, local AI fixtures: no paid provider calls.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile, mkdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=path.resolve(fileURLToPath(new URL('../static/',import.meta.url)));
const uploads=[],generations=[],saved=[];
let failNext=false,referenceSupported=true,resultImage;
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/')){
  const chunks=[];for await(const b of req)chunks.push(b);const body=Buffer.concat(chunks);
  let reply={};
  if(u.pathname==='/api/v1/ai/status')reply={images:true,image_references:referenceSupported};
  else if(u.pathname==='/api/v1/media'){
   const form=await new Response(body,{headers:{'Content-Type':req.headers['content-type']}}).formData();
   uploads.push({purpose:form.get('purpose'),file:Buffer.from(await form.get('file').arrayBuffer())});
   reply={id:`asset-${uploads.length}`,url:'/result.png',thumb_url:'/result.png'};
  }else if(u.pathname==='/api/v1/ai/generate'){
   generations.push(JSON.parse(body));
   if(failNext){failNext=false;res.writeHead(502,{'Content-Type':'application/json'});return res.end(JSON.stringify({error:{code:'provider_error',message:'Тестовая ошибка провайдера'}}))}
   reply={id:`result-${generations.length}`,url:'/result.png',thumb_url:'/result.png'};
  }else if(u.pathname==='/api/v1/test-save')saved.push(JSON.parse(body));
  else throw new Error(`Unexpected API ${u.pathname}`);
  res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(reply));
 }
 if(u.pathname==='/result.png'){res.writeHead(200,{'Content-Type':'image/png'});return res.end(resultImage)}
 if(u.pathname.startsWith('/static/')){
  const f=path.resolve(root,u.pathname.slice(8));if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end()}
  res.writeHead(200,{'Content-Type':f.endsWith('.css')?'text/css':'text/javascript'});return res.end(await readFile(f));
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end(`<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/social-polish.css"><div id="app"></div><script type="module">import {h,render} from '/static/vendor/preact/index.js';import {AISticker} from '/static/app/ai.js';import {ChatDialog} from '/static/app/chatdialog.js';render(h(ChatDialog,{title:'Стикеры',close:()=>{}},h(AISticker,{created:async p=>{await fetch('/api/v1/test-save',{method:'POST',body:JSON.stringify(p)})}})),document.getElementById('app'));</script></html>`);
 }catch(e){res.writeHead(500);res.end(String(e))}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
const errors=[],url=`http://127.0.0.1:${server.address().port}`;
try{
 const page=await browser.newPage({viewport:{width:1100,height:1000}});page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(url);const canvas=page.getByLabel('Холст для рисунка');await canvas.waitFor();
 const snapshot=()=>canvas.evaluate(c=>c.toDataURL());const blank=await snapshot();
 resultImage=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=24;c.height=24;const x=c.getContext('2d');x.fillStyle='#ee6633';x.fillRect(0,0,24,24);return c.toDataURL().split(',')[1]}),'base64');
 const png={name:'example.png',mimeType:'image/png',buffer:resultImage};
 const generate=page.getByRole('button',{name:'Улучшить с ИИ',exact:true});
 const idle=()=>page.waitForFunction(()=>document.querySelector('.ai-sticker-editor').getAttribute('aria-busy')==='false');
 await page.getByLabel('Что улучшить с ИИ?',{exact:true}).fill('Аккуратный кот, цвета как на примере');assert.ok(await generate.isDisabled());
 await canvas.evaluate(c=>c.scrollIntoView({block:'center'}));const box=await canvas.boundingBox();
 await page.mouse.move(box.x+60,box.y+70);await page.mouse.down();await page.mouse.move(box.x+180,box.y+160,{steps:12});await page.mouse.up();
 const drawn=await snapshot();
 assert.ok(drawn!==blank,'pointer drawing changed canvas');assert.ok(await generate.isEnabled());
 await page.getByRole('button',{name:'Отменить штрих',exact:true}).click();assert.equal(await snapshot(),blank);
 await page.getByRole('button',{name:'Повторить штрих',exact:true}).click();assert.equal(await snapshot(),drawn);
 await page.getByRole('button',{name:'Очистить',exact:true}).click();assert.equal(await snapshot(),blank);assert.ok(await generate.isDisabled());
 await page.getByRole('button',{name:'Отменить штрих',exact:true}).click();assert.equal(await snapshot(),drawn);
 await page.getByRole('button',{name:'Ластик',exact:true}).click();await canvas.evaluate(c=>c.scrollIntoView({block:'center'}));const eraserBox=await canvas.boundingBox();
 await page.mouse.click(eraserBox.x+60,eraserBox.y+70);assert.notEqual(await snapshot(),drawn);
 await page.getByRole('button',{name:'Отменить штрих',exact:true}).click();assert.equal(await snapshot(),drawn);
 await page.getByLabel('Картинка-пример для ИИ',{exact:true}).setInputFiles(png);
 failNext=true;await generate.click();await page.getByText('Тестовая ошибка провайдера',{exact:true}).waitFor();
 assert.equal(await snapshot(),drawn);assert.equal(uploads.length,2);assert.equal(saved.length,0);
 assert.equal(uploads[0].purpose,'sticker');assert.equal(uploads[1].purpose,'sticker');
 assert.ok(uploads[0].file.equals(Buffer.from(drawn.split(',')[1],'base64')));assert.ok(uploads[1].file.equals(resultImage));
 assert.deepEqual(generations[0],{kind:'image',prompt:'Аккуратный кот, цвета как на примере',source_media_id:'asset-1',reference_media_id:'asset-2'});
 await generate.click();await page.getByText('Сохранён в «Моих стикерах»',{exact:true}).waitFor();
 assert.equal(uploads.length,2,'retry should reuse uploaded images');assert.equal(saved.length,1);assert.equal(await snapshot(),drawn);
 await page.getByRole('button',{name:'Изменить этот результат',exact:true}).click();await page.getByRole('button',{name:'Нарисовать',exact:true}).click();assert.equal(await snapshot(),drawn);
 // Hidden images must never be sent in text-only mode.
 await page.getByRole('button',{name:'По описанию',exact:true}).click();await page.getByLabel('Стикер с ИИ: опишите картинку',{exact:true}).fill('Новый кот');
 await page.getByRole('button',{name:'Создать ещё вариант',exact:true}).click();await idle();
 assert.equal(generations.at(-1).source_media_id,undefined);assert.equal(generations.at(-1).reference_media_id,undefined);
 await page.getByRole('button',{name:'Нарисовать',exact:true}).click();assert.equal(await snapshot(),drawn);
 // Drawing changes invalidate only its upload, not the reference.
 await page.getByRole('button',{name:'Кисть',exact:true}).click();await canvas.evaluate(c=>c.scrollIntoView({block:'center'}));const newBox=await canvas.boundingBox();await page.mouse.click(newBox.x+50,newBox.y+200);
 await generate.click();await idle();assert.equal(uploads.length,3);assert.equal(generations.at(-1).source_media_id,'asset-3');assert.equal(generations.at(-1).reference_media_id,'asset-2');
 // Existing uploaded-image editing is retained.
 await page.getByRole('button',{name:'Загрузить картинку',exact:true}).click();await page.getByLabel('Изображение для изменения с ИИ',{exact:true}).setInputFiles(png);
 await page.getByRole('button',{name:'Убрать пример',exact:true}).click();await generate.click();await idle();
 assert.equal(generations.at(-1).source_media_id,'asset-4');assert.equal(generations.at(-1).reference_media_id,undefined);
 await page.getByRole('button',{name:'Нарисовать',exact:true}).click();
 if(process.env.E2E_ARTIFACTS){await mkdir(process.env.E2E_ARTIFACTS,{recursive:true});await page.screenshot({path:path.join(process.env.E2E_ARTIFACTS,'graffiti-desktop.png')})}
 const phone=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});const mobile=await phone.newPage();mobile.on('pageerror',e=>errors.push(String(e)));await mobile.goto(url);
 const mobileCanvas=mobile.getByLabel('Холст для рисунка');await mobileCanvas.evaluate(c=>c.scrollIntoView({block:'center'}));const beforeTouch=await mobileCanvas.evaluate(c=>c.toDataURL()),rect=await mobileCanvas.boundingBox();
 const cdp=await phone.newCDPSession(mobile);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+40,y:rect.y+40}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+140,y:rect.y+150}]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 assert.notEqual(await mobileCanvas.evaluate(c=>c.toDataURL()),beforeTouch);
 for(const theme of ['light','dark']){
  await mobile.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
  assert.equal(await mobile.locator('.chat-dialog-body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true,'mobile horizontal overflow');
  if(process.env.E2E_ARTIFACTS)await mobile.screenshot({path:path.join(process.env.E2E_ARTIFACTS,`graffiti-mobile-${theme}.png`)});
 }
 referenceSupported=false;await mobile.reload();assert.ok(await mobile.getByLabel('Картинка-пример для ИИ',{exact:true}).isDisabled());
 assert.deepEqual(errors,[]);console.log('PASS: drawing, undo/redo/clear/eraser, independent reference, failed AI retry, preserved original, text/upload modes, touch and responsive themes');
}finally{await browser.close();await new Promise(r=>server.close(r))}
