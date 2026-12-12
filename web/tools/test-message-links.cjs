const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const messages=[
 {id:1,body:'Посмотри https://example.com/path?q=hello%20world#part.'},
 {id:2,body:'https://example.org/one и https://example.net/two'},
 {id:3,body:'Без ссылки javascript:alert(1)'}
].map(m=>({...m,conversation_id:7,sender_id:1,attachments:[],created_at:'2026-12-06T10:00:00Z'}));
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/v1/')){
  if (url.pathname.endsWith('/reactions')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[]}));return;}
  if (url.pathname.endsWith('/important')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message_ids:[]}));return;}
  const result=url.pathname==='/api/v1/conversations'?{items:[{id:7,kind:'direct',peer:{id:1,first_name:'Отправитель',username:'sender'}}]}:url.pathname==='/api/v1/conversations/7/messages'?{items:messages}:{items:[]};
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));return;
 }
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<meta charset="utf-8"><div id="mount"></div>');return;}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('http://127.0.0.1:'+server.address().port);
  await page.evaluate(async()=>{
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(window.denyClipboard)throw Error('denied');window.copied=text;}}});
   const {h,render}=await import('/static/vendor/preact/index.js');const {setMe}=await import('/static/app/session.js');setMe({id:2,first_name:'Получатель',username:'recipient'});
   const {ChatPage}=await import('/static/app/messages.js');render(h(ChatPage,{id:7}),document.getElementById('mount'));
  });
  await page.locator('#message-1').getByRole('button',{name:'Действия с сообщением'}).click();
  await page.getByRole('button',{name:'Копировать ссылку',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.copied),'https://example.com/path?q=hello%20world#part');
  await page.locator('#message-2').getByRole('button',{name:'Действия с сообщением'}).click();
  await page.getByRole('button',{name:'Копировать ссылку…',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Копировать ссылку https://example.net/two',exact:true}).click();
  assert.equal(await page.evaluate(()=>window.copied),'https://example.net/two');
  await page.locator('#message-3').getByRole('button',{name:'Действия с сообщением'}).click();
  assert.equal(await page.getByRole('button',{name:/Копировать ссылку/}).count(),0);
  await page.evaluate(()=>window.denyClipboard=true);
  await page.locator('#message-1').getByRole('button',{name:'Действия с сообщением'}).click();
  await page.getByRole('button',{name:'Копировать ссылку',exact:true}).click();
  assert.equal(await page.getByLabel('Ссылка для копирования').inputValue(),'https://example.com/path?q=hello%20world#part');
  const parsed=await page.evaluate(async()=>{const {messageLinks}=await import('/static/app/message-links.js');return messageLinks('(https://example.com/a_(b)). https://example.org/x?y=1#z https://example.org/x?y=1#z javascript:alert(1) https://');});
  assert.deepEqual(parsed,['https://example.com/a_(b)','https://example.org/x?y=1#z']);
  assert.deepEqual(errors,[]);console.log('PASS: received URL, multiple links, no unsafe scheme, denied clipboard fallback, punctuation and deduplication');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
