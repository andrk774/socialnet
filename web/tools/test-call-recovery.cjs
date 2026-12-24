const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
let status='ringing',failPoll=false,holdHeartbeat=false,pendingHeartbeat,denied=false;
const peer={id:2,username:'qa',first_name:'Mango',last_name:'',avatar_url:null};
const call=()=>({id:42,caller_id:2,callee_id:1,video:false,status,offer:'v=0',peer,created_at:new Date().toISOString()});
const server=http.createServer((req,res)=>{
 res.setHeader('Content-Type','application/json');
 if(req.url==='/api/v1/calls/config')return res.end('{"ice_servers":[]}');
 if(req.url==='/api/v1/calls')return res.end(JSON.stringify({items:status==='ended'?[]:[call()]}));
 if(req.url==='/api/v1/calls/42') {if(denied){res.writeHead(403);return res.end('{"error":{"code":"forbidden","message":"Denied"}}');}if(failPoll){res.writeHead(503);return res.end('{"error":{"code":"unavailable","message":"Temporary outage"}}');}return res.end(JSON.stringify(call()));}
 if(req.url==='/api/v1/calls/42/action'){let raw='';req.on('data',x=>raw+=x);req.on('end',()=>{const {action}=JSON.parse(raw);if(action==='heartbeat'&&holdHeartbeat){pendingHeartbeat=res;return;}if(action==='answer')status='active';if(action==='end'||action==='decline')status='ended';res.writeHead(204).end();});return;}
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="ru" data-theme="light"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><main id="mount"></main></html>');}
 // The rooms page is outside this personal-call regression.
 if(req.url==='/app/conference.js'){res.setHeader('Content-Type','text/javascript');return res.end('export const CallRoomsCard=()=>null;');}
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/static\//,'/'),file=path.resolve(root,'.'+name);
 if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{channel:'chrome'})});
 try{
 const page=await browser.newPage({viewport:{width:1200,height:800}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`http://127.0.0.1:${server.address().port}/`);
 await page.evaluate(async()=>{
  const audio=new AudioContext(),destination=audio.createMediaStreamDestination();window.testStream=destination.stream;
  navigator.mediaDevices.getUserMedia=async()=>{
    const stream=destination.stream.clone();
    window.testStream=stream;
    return stream;
  };
  window.RTCPeerConnection=class {
   iceGatheringState='complete';connectionState='new';localDescription=null;
   addTrack(){}async createAnswer(){return {type:'answer',sdp:window.testRoute?'v=0\r\na=candidate:1 1 UDP 100 192.0.2.5 9000 typ host\r\n':'v=0'};}async setRemoteDescription(d){this.remoteDescription=d;}
   async setLocalDescription(d){this.localDescription=d;setTimeout(()=>{this.connectionState='connected';this.onconnectionstatechange?.();this.ontrack?.({streams:[destination.stream]});},20);}
   close(){this.connectionState='closed';}
  };
  const {h,render}=await import('/vendor/preact/index.js');const {setMe}=await import('/app/session.js');setMe({id:1});
  const {CallManager}=await import('/app/calls.js');render(h(CallManager),document.getElementById('mount'));
 });
 const dialog=page.getByRole('dialog',{name:'Звонок',exact:true});await dialog.getByText('Входящий аудиозвонок').waitFor();
 assert.equal(await dialog.locator('video').count(),0);assert.equal(await dialog.locator('audio').count(),0);
 const declined=page.waitForResponse(r=>r.url().endsWith('/calls/42/action')&&r.request().postDataJSON()?.action==='decline');
 await dialog.getByRole('button',{name:'Принять',exact:true}).click();
 await dialog.getByText(/Не удалось установить связь/).waitFor({timeout:5000});
 await declined;
 assert.equal(status,'ended');
 assert(await page.evaluate(()=>testStream.getTracks().every(t=>t.readyState==='ended')));
 await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
 await page.evaluate(()=>{window.testRoute=true;});
 status='ringing';
 await dialog.getByText('Входящий аудиозвонок').waitFor({timeout:7000});
 await dialog.getByRole('button',{name:'Принять',exact:true}).click();await dialog.getByText('Соединение установлено',{exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.call-window audio')?.srcObject?.getAudioTracks().length===1);
 assert.equal(await dialog.locator('video').count(),0);assert.equal(await dialog.locator('audio[controls]').count(),0);
 await dialog.getByRole('button',{name:'Выключить микрофон',exact:true}).click();assert(await page.evaluate(()=>testStream.getAudioTracks().every(t=>!t.enabled)));
 await dialog.getByRole('button',{name:'Включить микрофон',exact:true}).click();assert(await page.evaluate(()=>testStream.getAudioTracks().every(t=>t.enabled)));
 failPoll=true;await dialog.locator('.call-network-notice').waitFor({timeout:7000});assert(await dialog.getByText('Соединение установлено',{exact:true}).isVisible());
 failPoll=false;await dialog.locator('.call-network-notice').waitFor({state:'detached',timeout:7000});
 for(const width of [390,1200]){await page.setViewportSize({width,height:800});assert(await dialog.locator('.call-window').evaluate(e=>e.scrollWidth<=e.clientWidth+1));if(process.env.CALL_SHOTS){fs.mkdirSync(process.env.CALL_SHOTS,{recursive:true});await page.screenshot({path:path.join(process.env.CALL_SHOTS,`audio-call-${width}.png`)});}}
 holdHeartbeat=true;await new Promise((resolve,reject)=>{const limit=Date.now()+15000;const timer=setInterval(()=>{if(pendingHeartbeat){clearInterval(timer);resolve();}else if(Date.now()>limit){clearInterval(timer);reject(Error('No heartbeat'));}},50);});
 await dialog.getByRole('button',{name:'Завершить',exact:true}).click();await dialog.waitFor({state:'detached'});
 holdHeartbeat=false;pendingHeartbeat.writeHead(503).end('{"error":{"code":"unavailable","message":"Late heartbeat failure"}}');await page.waitForTimeout(500);assert.equal(await page.getByRole('dialog').count(),0,'stale heartbeat must not reopen an error');
 assert(await page.evaluate(()=>testStream.getTracks().every(t=>t.readyState==='ended')));
 status='ringing';holdHeartbeat=false;await dialog.getByText('Входящий аудиозвонок').waitFor({timeout:7000});status='ended';denied=true;
 await dialog.getByText('Доступ к звонку прекращён. Микрофон и камера выключены.',{exact:true}).waitFor({timeout:7000});assert.equal(await dialog.locator('.call-network-notice').count(),0);assert.equal(await dialog.locator('audio,video').count(),0);assert.deepEqual(errors,[]);
 console.log('PASS: incoming audio without video controls, connected audio, mute, signaling failure/recovery, mobile layout, late heartbeat failure after hangup, media release. Synthetic media/signaling; not a live network test.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
