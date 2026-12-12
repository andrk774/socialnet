const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"></head><body><div id="test"></div><script type="module">
import {h,render} from '/static/vendor/preact/index.js';import {useState} from '/static/vendor/preact/hooks.js';import {setLocale} from '/static/app/i18n.js';import {AIPanel,AISticker} from '/static/app/ai.js';
window.changeLocale=setLocale;window.saved=[];function Harness(){const [view,change]=useState('admin');window.showView=change;return view==='admin'?h(AIPanel):h(AISticker,{created:async p=>window.saved.push(p)});}render(h(Harness),document.querySelector('#test'));window.ready=true;
</script></body></html>`;
(async()=>{
 const calls=[],settings={enabled:true,allow_users:true,mode:'direct',provider:'openai',base_url:'https://api.example.org/v1',text_model:'test-text',image_model:'test-image',speech_model:'test-speech',auto_captions:false,key_set:true,monthly_microusd:1000000,request_microusd:1000};let savedSettings;
 const server=http.createServer((req,res)=>{const url=new URL(req.url,'http://localhost');
  if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
  if(url.pathname.startsWith('/api/')){let body='';req.on('data',x=>body+=x);req.on('end',()=>{calls.push({path:url.pathname,method:req.method,body});res.setHeader('Content-Type','application/json');let data={};
   if(url.pathname.endsWith('/admin/ai')){if(req.method==='PUT')savedSettings=JSON.parse(body);data=settings;}
   if(url.pathname.endsWith('/ai/status'))data={images:true,image_references:true};
   if(url.pathname.endsWith('/media'))data={id:'source-id',url:'/image.png'};
   if(url.pathname.endsWith('/ai/generate'))data={id:'result-id',url:'/image.png'};
   res.end(JSON.stringify(data));});return;}
  if(url.pathname==='/image.png'){res.setHeader('Content-Type','image/png');return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ioAAAAASUVORK5CYII=','base64'))}
  const target=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));if(!target.startsWith(root+path.sep)||!fs.existsSync(target)||!fs.statSync(target).isFile()){res.statusCode=404;return res.end()}
  res.setHeader('Content-Type',target.endsWith('.js')?'text/javascript':target.endsWith('.css')?'text/css':'text/plain');res.end(fs.readFileSync(target));
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>window.ready);await page.evaluate(()=>changeLocale('en'));
  await page.getByRole('heading',{name:'Artificial intelligence',exact:true}).waitFor();
  const model=page.getByLabel('Text model',{exact:true});await model.fill('мой-model');
  await page.evaluate(()=>changeLocale('ru'));assert.equal(await page.getByLabel('Модель текста',{exact:true}).inputValue(),'мой-model');
  await page.evaluate(()=>changeLocale('en'));await page.getByRole('button',{name:'Save AI settings',exact:true}).click();await page.getByText('Saved. Saving settings does not send requests to the provider.',{exact:true}).waitFor();
  assert.equal(savedSettings.text_model,'мой-model');assert.equal(savedSettings.api_key,'');assert.equal(savedSettings.clear_key,false);assert.equal(calls.some(x=>x.path.endsWith('/ai/test')),false);
  await page.evaluate(()=>showView('sticker'));await page.getByRole('heading',{name:'AI sticker',exact:true}).waitFor();
  const canvas=page.getByLabel('Drawing canvas',{exact:true});await canvas.scrollIntoViewIfNeeded();const box=await canvas.boundingBox();await page.mouse.move(box.x+30,box.y+30);await page.mouse.down();await page.mouse.move(box.x+70,box.y+70,{steps:8});await page.mouse.up();
  await page.getByLabel('What should the AI improve?',{exact:true}).fill('Сохрани мой рисунок');
  await page.evaluate(()=>changeLocale('ru'));assert.equal(await page.getByLabel('Что улучшить с ИИ?',{exact:true}).inputValue(),'Сохрани мой рисунок');assert(await page.getByRole('button',{name:'Отменить штрих',exact:true}).isEnabled());
  await page.evaluate(()=>changeLocale('en'));await page.getByRole('button',{name:'Improve with AI',exact:true}).click();await page.getByText('Saved to My stickers',{exact:true}).waitFor();
  const request=JSON.parse(calls.find(x=>x.path.endsWith('/ai/generate')).body);assert.equal(request.prompt,'Сохрани мой рисунок');assert.equal(request.source_media_id,'source-id');assert.equal((await page.evaluate(()=>saved))[0].id,'result-id');
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  assert.deepEqual(errors,[]);console.log(JSON.stringify({mockApi:true,adminEnglish:true,settingsDraftPreserved:true,noProviderCallOnSave:true,stickerEnglish:true,drawingAndPromptPreserved:true,originalPayload:true,saved:true,widths:[1280,390],pageErrors:errors}));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
