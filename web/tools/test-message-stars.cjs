const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static'),marks=new Set(),sockets=new Set(),writes=[];
let failImport=true, replyRequest;
let reactions=[{message_id:2,user_id:1,name:"Мария",emoji:"👍"}];
const messages=[1,2,3].map(id=>({id,conversation_id:7,sender_id:1,kind:'text',body:`Сообщение ${id}`,attachments:[],created_at:'2026-12-12T10:00:00Z'}));
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data))};
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname.startsWith('/api/v1/')){
  if(url.pathname==='/api/v1/messages/important'){
   const items=messages.filter(m=>marks.has(m.id)&&m.body.includes(url.searchParams.get('q'))).map(m=>({...m,conversation_title:'Чат'}));
   return json(res,{items,next_cursor:null});
  }
  if(url.pathname==='/api/v1/auth/login')return json(res,{access_token:'fixture-user-2'});
  if(url.pathname==='/api/v1/ws/ticket')return json(res,{ticket:'fixture-ticket'});
  if(url.pathname==='/api/v1/conversations/7/messages'&&req.method==='POST'){
   let data='';for await(const chunk of req)data+=chunk;
   replyRequest=JSON.parse(data);
   return json(res,{...messages[0],id:12,sender_id:2,body:replyRequest.body,reply:{id:replyRequest.reply_to_id,author:"Мария",snippet:"Сообщение 2",deleted:false}},201);
  }
  if(url.searchParams.get('around')==='4')return json(res,{items:[{...messages[0],id:4,body:"За пределами страницы"}]});
  if(url.pathname==='/api/v1/conversations/7/messages')return json(res,{items:[{...messages[0],id:11,reply:{id:4,author:"Иван",snippet:"За пределами страницы",deleted:false}},...messages.slice().reverse()]});
  if(url.pathname==='/api/v1/conversations/7/reactions')return json(res,{items:reactions});
  if(url.pathname==='/api/v1/conversations/7/messages/2/reaction'){
   reactions=reactions.filter(item=>item.user_id!==2);
   if(req.method==='PUT'){
    let data='';for await(const chunk of req)data+=chunk;
    reactions.push({message_id:2,user_id:2,name:"Иван",emoji:JSON.parse(data).emoji});
   }else assert.equal(req.method,'DELETE');
   for(const socket of sockets)socket.send(JSON.stringify({type:'message_reaction',data:{conversation_id:7,message_id:2}}));
   if(req.method==="DELETE")await new Promise(resolve=>setTimeout(resolve,450));
   return res.writeHead(204).end();
  }
  if(url.pathname==='/api/v1/conversations/7/important')return json(res,{message_ids:[...marks]});
  const match=url.pathname.match(/^\/api\/v1\/conversations\/7\/messages\/(\d+)\/important$/);
  if(match){
   const id=Number(match[1]);writes.push({id,method:req.method});
   if(id===2&&req.method==='PUT'&&failImport){failImport=false;return json(res,{error:{code:'temporary',message:'Не удалось перенести вторую отметку'}},503)}
   if(req.method==='PUT')marks.add(id);else if(req.method==='DELETE')marks.delete(id);else return res.writeHead(405).end();
   const event=JSON.stringify({type:'message_star',data:{conversation_id:7,message_id:id,important:req.method==='PUT'}});
   for(const socket of sockets)socket.send(event);
   return res.writeHead(204).end();
  }
  if(url.pathname==='/api/v1/conversations')return json(res,{items:[{id:7,kind:'group',title:'Общая беседа'}]});
  return json(res,{items:url.pathname==='/api/v1/conversations/7/messages'?messages.slice().reverse():[]});
 }
 if(url.pathname==='/fixture'){res.setHeader('Content-Type','text/html');return res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="mount"></div>')}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));
 if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file))}catch{res.writeHead(404).end()}
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
  const errors=[];
  async function device(width,legacy=[]){
   const page=await browser.newPage({viewport:{width,height:844}});
   page.on('pageerror',e=>errors.push(e.message));
   await page.routeWebSocket('**/api/v1/ws?ticket=*',socket=>{sockets.add(socket);socket.onClose(()=>sockets.delete(socket))});
   await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
   await page.evaluate(async legacy=>{
    localStorage.setItem('sn-message-stars-2',JSON.stringify(legacy));
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {login}=await import('/static/app/api.js');await login('fixture@example.test','fixture-only');
    const {setMe}=await import('/static/app/session.js');setMe({id:2,first_name:'Получатель',username:'recipient'});
    const {ChatPage}=await import('/static/app/messages.js');render(h(ChatPage,{id:7}),document.getElementById('mount'));
    const {startRealtime}=await import('/static/app/realtime.js');startRealtime();
   },legacy);
   await page.locator('#message-3').waitFor();
   return page;
  }
  const first=await device(1280,[1,2,999]),second=await device(390);
  const hasStar=async(page,id,want)=>{try{await page.waitForFunction(({id,want})=>document.querySelector(`#message-${id} .message-author`)?.textContent.includes('★')===want,{id,want});}catch(err){throw new Error(JSON.stringify({id,want,marks:[...marks],writes,errors,authors:await page.locator('.message-author').allTextContents(),alerts:await page.getByRole('alert').allTextContents()})+'\n'+err.message)}};
  const migrate=first.getByRole('button',{name:'Перенести отметки в аккаунт',exact:true});
  await migrate.click();
  await first.getByRole('alert').filter({hasText:'Не удалось перенести вторую отметку'}).waitFor();
  await hasStar(first,1,true);await hasStar(second,1,true);
  assert.deepEqual(await first.evaluate(()=>JSON.parse(localStorage.getItem('sn-message-stars-2'))),[2,999]);
  assert.equal(marks.has(2),false);
  await migrate.click();
  // The button changes its name while the PUT and subsequent refresh are pending.
  await first.waitForFunction(()=>!JSON.parse(localStorage.getItem('sn-message-stars-2')).includes(2));
  await migrate.waitFor({state:'detached'});
  await hasStar(second,2,true);
  assert.deepEqual(await first.evaluate(()=>JSON.parse(localStorage.getItem('sn-message-stars-2'))),[999],'unloaded old marks must be kept');
  assert.deepEqual(await second.evaluate(()=>JSON.parse(localStorage.getItem('sn-message-stars-2'))),[],'other device has no local state');
  await first.locator('#message-1').getByRole('button',{name:'Действия с сообщением'}).click();
  await first.getByRole('button',{name:'☆ Убрать из важного',exact:true}).click();
  await hasStar(first,1,false);await hasStar(second,1,false);
  const third=await device(390);await hasStar(third,2,true);await hasStar(third,1,false);
  // A reconnect must reload changes missed while the socket was unavailable.
  marks.add(3);
  for(const socket of [...sockets])socket.close({code:1000,reason:'fixture reconnect'});
  await hasStar(first,3,true);await hasStar(second,3,true);
  marks.delete(3); // Also recover missed updates when the tab regains focus.
  await second.evaluate(()=>window.dispatchEvent(new Event('focus')));await hasStar(second,3,false);
  await second.locator('#message-3').getByRole('button',{name:'Действия с сообщением'}).click();
  await second.getByRole('button',{name:'☆ Отметить как важное',exact:true}).click();
  await hasStar(first,3,true);await hasStar(second,3,true);
  assert.deepEqual(writes.map(x=>[x.method,x.id]),[['PUT',1],['PUT',2],['PUT',2],['DELETE',1],['PUT',3]]);
  const bar=page=>page.locator('#message-2 .reaction-bar');
  const dialog=first.getByRole('dialog',{name:'Реакции на сообщение'});
  await bar(first).getByText('👍 1').click();
  await dialog.getByText(/Мария/).waitFor();
  await dialog.getByText('👍',{exact:true}).click();
  await bar(second).getByText('👍 2').waitFor();
  await bar(first).getByText('👍 2').click();
  await dialog.getByText('🔥',{exact:true}).click();
  await bar(second).getByText('🔥 1').waitFor();
  await bar(first).getByText('🔥 1').click();
  await dialog.getByText('💩',{exact:true}).click();
  await bar(second).getByText('💩 1').waitFor();
  await bar(first).getByText('💩 1').click();
  await dialog.getByText('Снять реакцию').click();
  // The other socket can update before the initiating page receives its HTTP response.
  await dialog.waitFor({state:"detached"});
  await bar(second).getByText('💩 1').waitFor({state:'detached'});
  await bar(second).getByText('👍 1').waitFor();
  const input=first.locator('.chat-form textarea');
  await input.fill('Мой ответ');
  for(const id of [1,2]){
   await first.locator('#message-'+id).getByRole('button',{name:'Действия с сообщением'}).click();
   await first.getByRole('button',{name:'↩ Ответить',exact:true}).click();
   assert.equal(await input.inputValue(),'Мой ответ');
  }
  await first.locator('.chat-send').click();
  await first.locator('#message-12 .reply-preview').waitFor();
  assert.equal(replyRequest.reply_to_id,2);assert.equal(replyRequest.body,'Мой ответ');
  await first.locator('#message-11 .reply-preview').click();
  await first.waitForFunction(()=>document.activeElement?.id==='message-4');
  for(const socket of sockets)socket.send(JSON.stringify({type:'message_updated',data:{...messages[1],body:'',deleted_at:new Date().toISOString()}}));
  await first.locator('#message-12').getByText('Исходное сообщение удалено').waitFor();
  await second.evaluate(async()=>{
   const {h,render}=await import('/static/vendor/preact/index.js');
   const {ImportantMessages}=await import('/static/app/important-messages.js');
   render(h(ImportantMessages,{}),document.getElementById('mount'));
  });
  await second.getByText('★ Важные сообщения').click();
  await second.locator('a[href="/im/7?message=3"]').waitFor();
  await second.getByRole('searchbox').fill('Сообщение 2');
  await second.locator('a[href="/im/7?message=3"]').waitFor({state:'detached'});
  await second.locator('a[href="/im/7?message=2"]').waitFor();
  await second.evaluate(async()=>{const {setLocale}=await import('/static/app/i18n.js');await setLocale('en')});
  assert.equal(await second.getByRole('searchbox',{name:'Search important messages'}).inputValue(),'Сообщение 2');
  assert.deepEqual(errors,[]);
  console.log('PASS: important search ru/en, reply draft, reference, around, deletion, reaction counts, participants, switch and remove, independent browser devices, private server marks, add/remove realtime, fresh login, reconnect/focus refresh, partial legacy import and retry, unloaded local marks preserved; 1280/390px mocked API');
 }finally{await browser?.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
