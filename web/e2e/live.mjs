import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.argv[2];
const executablePath=process.env.PLAYWRIGHT_EXECUTABLE_PATH||process.env.CHROME_PATH||undefined;
const browser=await chromium.launch({headless:true,executablePath,channel:executablePath?undefined:process.env.PLAYWRIGHT_CHANNEL||undefined,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required']});
const errors=[];
try {
 async function user(name){const c=await browser.newContext({permissions:['camera','microphone']});const p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(base);await p.evaluate(async name=>{const api=await import('/static/app/api.js');await api.login(`${name}@example.com`,`password-${name}`)},name);return p}
 const a=await user('alice'),b=await user('bob');
 const live=await a.evaluate(async()=>{const api=await import('/static/app/api.js');return api.post('/live',{title:'Live acceptance'})});
 const path=base+`/live/${live.id}`;
 await a.goto(path);await a.getByRole('button',{name:'Начать трансляцию',exact:true}).click();
 await a.getByRole('button',{name:'Выключить микрофон',exact:true}).waitFor();
 await b.goto(path);await b.getByRole('button',{name:'Смотреть',exact:true}).click();
 async function video(p){await p.waitForFunction(()=>{const v=document.querySelector('video');return v?.srcObject&&v.readyState>=2&&v.videoWidth>0},null,{timeout:60000});const first=await p.locator('video').evaluate(v=>v.currentTime);await p.waitForFunction(t=>document.querySelector('video')?.currentTime>t+1,first,{timeout:15000})}
 await video(b);
 await a.getByRole('button',{name:'Выключить микрофон',exact:true}).click();
 assert.equal(await a.locator('video').evaluate(v=>v.srcObject.getAudioTracks()[0].enabled),false);
 await a.getByRole('button',{name:'Включить микрофон',exact:true}).click();
 await b.getByLabel('Сообщение в эфир').fill('Acceptance chat');await b.getByRole('button',{name:'Отправить',exact:true}).click();await a.getByText('Acceptance chat',{exact:true}).waitFor({timeout:15000});
 await a.reload();await a.getByRole('button',{name:'Возобновить трансляцию',exact:true}).click();
 await video(b);
 await b.getByRole('button',{name:'Отключиться',exact:true}).click();await b.getByRole('button',{name:'Смотреть',exact:true}).click();await video(b);
 await a.getByRole('button',{name:'Завершить эфир',exact:true}).click();await b.getByText(/Завершён ·/).waitFor({timeout:15000});
 await b.waitForFunction(()=>!document.querySelector('video')?.srcObject,null,{timeout:15000});
 if(live.transport==='server'){
  await a.waitForFunction(()=>document.querySelector('a[download]'),null,{timeout:45000});
  const result=await a.evaluate(async()=>{const link=document.querySelector('a[download]');const r=await fetch(link.href);return {status:r.status,type:r.headers.get('content-type'),bytes:(await r.arrayBuffer()).byteLength}});
  assert.equal(result.status,200);assert.equal(result.type,'video/mp4');assert.ok(result.bytes>1000);console.log('Server recording downloaded:',result.bytes);
 }
 assert.deepEqual(errors,[]);console.log('PASS:',live.transport,'video frames, microphone, chat, broadcaster reload, viewer rejoin, end');
}catch(e){for(const c of browser.contexts())for(const p of c.pages())console.error('PAGE',p.url(),await p.locator('body').innerText());console.error('JS',errors);throw e}finally{await browser.close()}
