import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=path.resolve(fileURLToPath(new URL('../static/',import.meta.url)));
let uploaded=Buffer.alloc(0),published;
const server=createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/')){
  const chunks=[];for await(const b of req)chunks.push(b);const body=Buffer.concat(chunks);
  if(u.pathname==='/api/v1/media')uploaded=body;
  if(u.pathname==='/api/v1/stories'&&req.method==='POST')published=JSON.parse(body.toString());
  res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(u.pathname==='/api/v1/media'?{id:'photo-mask'}:{items:[],id:1}));
 }
 if(u.pathname.startsWith('/static/')){
  const f=path.resolve(root,u.pathname.slice(8));if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end()}
  res.writeHead(200,{'Content-Type':f.endsWith('.css')?'text/css':'text/javascript'});return res.end(await readFile(f));
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(`<!doctype html><html lang="ru"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="app"></div><script type="module">import {h,render} from '/static/vendor/preact/index.js';import {Stories} from '/static/app/stories.js';render(h(Stories),document.getElementById('app'));</script></html>`);
 }catch(e){res.writeHead(500);res.end(String(e))}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1000,height:900}}),errors=[];page.on('pageerror',e=>errors.push(String(e)));
 await page.goto(`http://127.0.0.1:${server.address().port}`);
 const bytes=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=600;c.height=800;const x=c.getContext('2d');x.fillStyle='#b9cddd';x.fillRect(0,0,600,800);return c.toDataURL().split(',')[1]}),'base64');
 const photo={name:'portrait.png',mimeType:'image/png',buffer:bytes};
 await page.getByRole('button',{name:'Моя история',exact:true}).click();await page.getByLabel('Фото для истории').setInputFiles(photo);
 const publish=page.getByRole('button',{name:'Опубликовать историю',exact:true});await page.waitForFunction(()=>!document.querySelector('button.primary:disabled'));
 const original=await page.locator('canvas').evaluate(c=>c.toDataURL());
 for(const name of ['Очки','Кошачьи ушки','Корона','Сердечки']){
  await page.getByRole('button',{name,exact:true}).click();await page.waitForFunction(()=>!document.querySelector('button.primary:disabled'));
  assert.notEqual(await page.locator('canvas').evaluate(c=>c.toDataURL()),original);
 }
 await page.getByRole('button',{name:'Сердечки',exact:true}).click();await page.waitForFunction(()=>!document.querySelector('button.primary:disabled'));
 await page.getByLabel('Размер маски',{exact:true}).fill('70');await page.getByLabel('Поворот маски',{exact:true}).fill('25');
 const box=await page.locator('canvas').boundingBox();await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.7,box.y+box.height*.4);await page.mouse.up();
 assert.ok(Number(await page.getByLabel('По горизонтали',{exact:true}).inputValue())>65);
 await page.locator('.story-mask-presets summary').click();
 const downloadEvent=page.waitForEvent('download');await page.getByRole('button',{name:'Скачать настройки маски'}).click();
 const download=await downloadEvent,preset=JSON.parse(await readFile(await download.path(),'utf8'));
 assert.equal(preset.format,'socialnet.story-mask');assert.equal(preset.effects[0].kind,'hearts');assert.equal(preset.effects[0].rotation,25);
 preset.effects[0].kind='crown';preset.effects[0].x=25;
 await page.getByLabel('Загрузить настройки маски').setInputFiles({name:'mask.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(preset))});
 await page.waitForFunction(()=>document.querySelector('.story-mask-options button[aria-pressed=true]')?.textContent==='Корона');
 assert.equal(await page.getByLabel('По горизонтали',{exact:true}).inputValue(),'25');
 await page.getByLabel('Загрузить настройки маски').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"version":9000}')});
 await page.getByRole('alert').filter({hasText:'Нужен формат'}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Корона',exact:true}).getAttribute('aria-pressed'),'true');
 for(const width of [390,320]){await page.setViewportSize({width,height:900});assert.equal(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true,`dialog overflow ${width}`)}
 if(process.argv[2])await page.screenshot({path:process.argv[2],fullPage:true});
 await page.getByLabel('Подпись',{exact:true}).fill('История с маской');await publish.click();await page.locator('dialog').waitFor({state:'detached'});
 assert.ok(uploaded.includes(Buffer.from('filename="story-mask.jpg"')));assert.ok(uploaded.includes(Buffer.from([255,216,255])));assert.equal(published.caption,'История с маской');assert.equal(published.photo_id,'photo-mask');
 await page.getByRole('button',{name:'Моя история',exact:true}).click();await page.getByLabel('Фото для истории').setInputFiles(photo);
 await page.getByRole('button',{name:'Очки',exact:true}).click();await page.getByRole('button',{name:'Без маски',exact:true}).click();await publish.click();await page.locator('dialog').waitFor({state:'detached'});
 assert.ok(uploaded.includes(Buffer.from('filename="portrait.png"')));
 await page.getByRole('button',{name:'Моя история',exact:true}).click();await page.getByLabel('Фото для истории').setInputFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
 await page.getByRole('alert').filter({hasText:'Не удалось открыть фото'}).waitFor();assert.equal(await publish.isDisabled(),true);
 assert.deepEqual(errors,[]);console.log('PASS: four masks, preset export/import and invalid preset, repeated selection, drag/size/rotation, mobile 320/390, JPEG upload and caption, original upload without mask, invalid image.');
}finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
