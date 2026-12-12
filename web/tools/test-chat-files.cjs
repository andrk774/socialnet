const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
let uploads=0,failUpload=true,failSend=true;const requests=[],messages=new Map();
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value))};
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname.startsWith('/api/v1/')){
  if (u.pathname.endsWith('/reactions')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[]}));return;}
  if (u.pathname.endsWith('/important')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message_ids:[]}));return;}
  if(req.method==='POST'&&['/api/v1/media','/api/v1/documents'].includes(u.pathname)){
   for await(const chunk of req){};
   uploads++;if(failUpload){failUpload=false;return json(res,{error:{code:'temporary',message:'Повторите загрузку'}},503)}
   return json(res,{id:`00000000-0000-4000-8000-${String(uploads).padStart(12,'0')}`});
  }
  if(req.method==='POST'&&u.pathname==='/api/v1/conversations/7/messages'){
   let body='';for await(const chunk of req)body+=chunk;const data=JSON.parse(body);requests.push(data);
   if(!messages.has(data.client_id))messages.set(data.client_id,{...data,id:99,conversation_id:7,sender_id:2,created_at:new Date().toISOString()});
   if(failSend){failSend=false;return json(res,{error:{code:'temporary',message:'Повторите отправку'}},503)}
   return json(res,messages.get(data.client_id));
  }
  return json(res,u.pathname==='/api/v1/conversations'?{items:[{id:7,kind:'direct',peer:{id:1,first_name:'Получатель',username:'recipient'}}]}:{items:[]});
 }
 if(u.pathname==='/fixture'){res.setHeader('Content-Type','text/html');res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/chat-design.css"><div id="mount"></div>');return}
 const file=path.resolve(root,'.'+u.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/fixture');
  await page.evaluate(async()=>{const {h,render}=await import('/static/vendor/preact/index.js');const {setMe}=await import('/static/app/session.js');setMe({id:2,first_name:'Отправитель',username:'sender'});const {ChatPage}=await import('/static/app/messages.js');render(h(ChatPage,{id:7}),document.getElementById('mount'))});
  const picker=page.locator('input[aria-label="Выбрать файлы"]'),send=page.getByRole('button',{name:'Отправить',exact:true});
  await picker.waitFor({state:'attached'});assert.equal(await picker.getAttribute('multiple'),'');
  const file=n=>({name:`file-${n}.txt`,mimeType:'text/plain',buffer:Buffer.from(`test ${n}`)});
  await picker.setInputFiles(Array.from({length:20},(_,i)=>file(i)));
  await page.waitForFunction(()=>document.querySelectorAll('.chat-file-card').length===20 && !document.querySelector('.chat-file-card[aria-busy="true"]'));
  assert.equal(await send.isDisabled(),true);assert.equal(requests.length,0);
  await page.getByRole('button',{name:'Повторить загрузку'}).click();await send.waitFor();
  await page.waitForFunction(()=>!document.querySelector('.chat-send').disabled);
  const before=uploads;await picker.setInputFiles(file(21));await page.getByText('Можно прикрепить до 20 вложений.',{exact:false}).waitFor();assert.equal(uploads,before);
  await page.getByRole('button',{name:'Удалить вложение: file-0.txt',exact:true}).click();assert.equal(await page.locator('.chat-file-card').count(),19);
  await picker.setInputFiles(file(20));await page.waitForFunction(()=>document.querySelectorAll('.chat-file-card').length===20&&!document.querySelector('.chat-send').disabled);
  await page.getByRole('textbox',{name:'Сообщение',exact:true}).fill('Двадцать файлов одним сообщением');
  await send.click();await page.getByText('Повторите отправку',{exact:true}).waitFor();assert.equal(await page.locator('.chat-file-card').count(),20);
  const uploaded=uploads;await send.click();await page.waitForFunction(()=>!document.querySelector('.chat-file-draft'));
  assert.equal(uploads,uploaded);assert.equal(requests.length,2);assert.equal(requests[0].client_id,requests[1].client_id);assert.equal(messages.size,1);
  assert.equal(requests[0].attachments.length,20);assert.equal(new Set(requests[0].attachments.map(a=>a.id)).size,20);
  console.log('PASS: multiple picker, 20 drafts, 21st rejected before upload, remove/add, upload retry, single message, retained drafts and idempotent retry after committed response loss.');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
