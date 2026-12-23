const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const room={revision:1,title:'Звонок в беседе с длинным названием',owner:1,ended:false,people:[],zones:[{id:0,name:'Общий зал'}],signals:[],chat:[],captions:[],reactions:[],recording:'',broadcast:'',watch:null};
const payload=()=>({id:'qa',conversation_id:1,room,server_time:Date.now(),max_speakers:8,max_viewers:8});
const server=http.createServer((req,res)=>{
 res.setHeader('Content-Type','application/json');
 if(req.url==='/api/v1/calls/config')return res.end('{"ice_servers":[],"relay_configured":true}');
 if(req.url==='/api/v1/call-rooms/qa/action'){let raw='';req.on('data',x=>raw+=x);req.on('end',()=>{const a=JSON.parse(raw);room.revision++;if(a.action==='join')room.people=[{id:1,name:'Mango',client:a.client,zone:0,seen:Date.now(),viewer:false,mic:a.mic,camera:a.camera,mute_version:0,camera_version:0}];if(a.action==='leave')room.people=[];res.end(JSON.stringify(payload()));});return;}
 if(req.url.startsWith('/api/v1/call-rooms/qa?'))return res.end(JSON.stringify(payload()));
 if(req.url==='/'){res.setHeader('Content-Type','text/html');return res.end('<!doctype html><html lang="ru" data-theme="dark"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><link rel="stylesheet" href="/static/conference.css"><link rel="stylesheet" href="/static/mobile-layout.css"><main id="mount"></main></html>');}
 const file=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname.replace(/^\/static\//,'/'));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{res.setHeader('Content-Type',file.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(file));}catch{res.writeHead(404).end();}
});
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{channel:'chrome'}),args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(`http://127.0.0.1:${server.address().port}/`);
 await page.evaluate(async()=>{const {h,render}=await import('/vendor/preact/index.js');const {setMe}=await import('/app/session.js');setMe({id:1,first_name:'Mango',last_name:''});const {ConferencePage}=await import('/app/conference.js');render(h(ConferencePage,{id:'qa'}),document.getElementById('mount'));});
 const join=page.getByRole('button',{name:'Присоединиться',exact:true});await join.waitFor();await page.waitForFunction(()=>!document.querySelector('.conf-primary').disabled);
 for(const width of [320,360,390]){await page.setViewportSize({width,height:844});assert(await page.locator('.conf-lobby').evaluate(e=>e.scrollWidth<=e.clientWidth+1),'lobby overflow');for(const button of await page.locator('.conf-header button').all())assert(await button.evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth;}),'header button clipped');}
 await page.setViewportSize({width:390,height:844});if(process.env.CALL_SHOTS)await page.screenshot({path:path.join(process.env.CALL_SHOTS,'room-lobby-390.png')});
 await join.click();await page.getByRole('button',{name:'Выйти из звонка',exact:true}).waitFor();
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:844,height:390}]){await page.setViewportSize(viewport);for(const b of await page.locator('.conf-controls button').all())assert(await b.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1;}),'call control clipped');assert(await page.locator('.conf-main').evaluate(e=>e.scrollWidth<=e.clientWidth+1));if(process.env.CALL_SHOTS)await page.screenshot({path:path.join(process.env.CALL_SHOTS,`room-active-${viewport.width}.png`)});}
 await page.getByRole('button',{name:'Выключить микрофон',exact:true}).click();await page.getByRole('button',{name:'Включить микрофон',exact:true}).waitFor();assert.deepEqual(errors,[]);console.log('PASS: actual room lobby and joined UI at 320/360/390px, landscape 844x390, every call control within viewport. Synthetic room and media.');
 }finally{await browser.close();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
