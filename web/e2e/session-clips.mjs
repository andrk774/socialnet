// Mock server + real browser: session restoration and actual clip playback.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=path.resolve(fileURLToPath(new URL('../static/',import.meta.url)));
const shell=(await readFile(path.join(root,'index.html'),'utf8')).replace('</body>','<script type="module" src="/static/app/bundle.js"></script></body>');
const sample=process.argv[2];
if(!sample)throw new Error('Pass a local sample MP4 as first argument');
const user={id:1,username:'test',first_name:'Тест',last_name:'',email:'test@example.com',email_verified:true,role:'user',consent_required:false};
const clip=id=>({id,created_at:new Date().toISOString(),author:user,text:`Ролик ${id}`,videos:[{id:String(id),title:`Клип ${id}`,duration_sec:3,mp4_url:'/sample.mp4',hls_url:'',poster_url:''}],likes_count:0,comments_count:0,my_reaction:null});
let refreshStatus=200,meStatus=200,logoutStatus=200,inFlight=0,maxInFlight=0,likes=0;
const requests=[];
const server=createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  const json=(data,status=200,headers={})=>{res.writeHead(status,{'Content-Type':'application/json',...headers});res.end(JSON.stringify(data))};
  if(u.pathname==='/api/v1/auth/providers')return json({local:true,providers:[]});
  if(u.pathname==='/api/v1/auth/login')return json({access_token:'test-access'},200,{'Set-Cookie':'refresh_token=test; Max-Age=2592000; HttpOnly; SameSite=Strict; Path=/api/v1/auth'});
  if(u.pathname==='/api/v1/auth/refresh'){
   inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await new Promise(r=>setTimeout(r,70));inFlight--;
   const status=refreshStatus!==200?refreshStatus:req.headers.cookie?.includes('refresh_token=test')?200:401;
   return json(status===200?{access_token:'restored-access'}:{error:{code:'unavailable',message:'Unavailable'}},status);
  }
  if(u.pathname==='/api/v1/auth/logout')return logoutStatus===200?json({},200,{'Set-Cookie':'refresh_token=; Max-Age=0; HttpOnly; Path=/api/v1/auth'}):json({error:{message:'Unavailable'}},503);
  if(u.pathname==='/api/v1/users/me')return json(meStatus===200?user:{error:{code:'unavailable',message:'Unavailable'}},meStatus);
  if(u.pathname==='/api/v1/clips'){requests.push(u.search);return json({items:u.searchParams.has('before')?[clip(1)]:[clip(3),clip(2)],next_cursor:u.searchParams.has('before')?null:2})}
  if(u.pathname.endsWith('/reactions')){likes+=req.method==='DELETE'?-1:1;return json({likes_count:likes})}
  if(u.pathname==='/api/v1/ws/ticket')return json({},503);
  if(u.pathname==='/api/v1/calls/config')return json({ice_servers:[]});
  if(u.pathname.startsWith('/api/'))return json({items:[],unread:0,next_cursor:null});
  if(u.pathname==='/sample.mp4'){res.writeHead(200,{'Content-Type':'video/mp4'});return res.end(await readFile(sample))}
  if(u.pathname==='/sw.js'){res.writeHead(404);return res.end()}
  if(u.pathname.startsWith('/static/')){
   const f=path.resolve(root,decodeURIComponent(u.pathname.slice(8)));
   if(!f.startsWith(root+path.sep)){res.writeHead(403);return res.end()}
   res.writeHead(200,{'Content-Type':f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.svg')?'image/svg+xml':'application/octet-stream'});return res.end(await readFile(f));
  }
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(shell);
 }catch(e){res.writeHead(500);res.end(String(e))}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
const errors=[];
try{
 let context=await browser.newContext({viewport:{width:390,height:844}});
 let page=await context.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.goto(base+'/clips');
 await page.getByLabel('Почта или логин',{exact:true}).fill('test@example.com');
 await page.getByLabel('Пароль',{exact:true}).fill('test-password');
 await page.getByRole('button',{name:'Войти',exact:true}).click();
 await page.getByRole('heading',{name:'Клипы',exact:true}).waitFor();
 const saved=await context.storageState();
 assert(saved.cookies.some(c=>c.name==='refresh_token'&&c.httpOnly&&c.expires>Date.now()/1000));
 assert(!JSON.stringify(saved.origins).includes('test-access'));
 await context.close();
 // A new browser context has no access token, only the saved persistent cookie.
 context=await browser.newContext({storageState:saved,viewport:{width:390,height:844}});
 page=await context.newPage();page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
 await page.goto(base+'/clips');
 await page.getByRole('heading',{name:'Клипы',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('video')&&!document.querySelector('video').paused);
 for(const [width,height] of [[320,568],[360,640],[394,754],[390,844]]) {
  await page.setViewportSize({width,height});
  await page.locator('.clip-social-actions').waitFor();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const layout=await page.evaluate(()=>{
   const rect=sel=>document.querySelector(sel).getBoundingClientRect();
   const tabs=[...document.querySelectorAll('.clips-mobile-nav a')].map(a=>a.getBoundingClientRect());
   const player=rect('.clips-feed');
   return {
    separated:tabs.length===4 && tabs.every((t,i)=>t.height>=40 && (!i||t.left>tabs[i-1].right)),
    aboveBar:player.bottom<=rect('.tabbar').top,
    reachable:[...document.querySelectorAll('.clip-actions button:not(:disabled)')].every(button=>{
     const r=button.getBoundingClientRect();
     return r.top>=player.top && r.bottom<=player.bottom && button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }),
    fits:document.documentElement.scrollWidth<=innerWidth
   };
  });
  assert.deepEqual(layout,{separated:true,aboveBar:true,reachable:true,fits:true},JSON.stringify({width,height,layout}));
 }
 assert(await page.locator('video').first().evaluate(v=>v.muted));
 await page.locator('.clip-actions').first().getByRole('button',{name:'Нравится',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[aria-label="Нравится"]').getAttribute('aria-pressed')==='true');assert.equal(likes,1);
 await page.getByRole('button',{name:'Следующий клип',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('video')[1]&&!document.querySelectorAll('video')[1].paused&&document.querySelectorAll('video')[0].paused);
 await page.waitForFunction(()=>document.querySelectorAll('.clip-card').length===3);
 assert(requests.some(q=>q.includes('before=2')));
 await page.getByRole('button',{name:'Ещё действия с клипом'}).click();
 assert.equal(await page.locator('.clip-menu-panel a').getAttribute('href'),'/p/2');
 await page.getByRole('button',{name:'Ещё действия с клипом'}).click();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.locator('.clip-actions').getByRole('button',{name:'Включить звук'}).click();
 assert.equal(await page.locator('video').nth(1).evaluate(v=>v.muted),false);
 await page.screenshot({path:'.qa/clips-mobile.png'});
 // A temporary server failure is not a logout; explicit retry restores access.
 refreshStatus=503;await page.reload();await page.getByRole('heading',{name:'Сервис временно недоступен'}).waitFor();
 assert.equal(await page.getByLabel('Пароль',{exact:true}).count(),0);
 refreshStatus=200;await page.getByRole('button',{name:'Повторить', exact:true}).click();await page.getByRole('heading',{name:'Клипы',exact:true}).waitFor();
 // Failed profile loading must not leave a permanent spinner.
 meStatus=503;await page.reload();await page.getByRole('heading',{name:'Сервис временно недоступен'}).waitFor();
 meStatus=200;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.getByRole('heading',{name:'Клипы',exact:true}).waitFor();
 // Simultaneous tabs serialize cookie rotation.
 maxInFlight=0;const second=await context.newPage();
 await Promise.all([page.reload(),second.goto(base+'/clips')]);
 await Promise.all([page.getByRole('heading',{name:'Клипы',exact:true}).waitFor(),second.getByRole('heading',{name:'Клипы',exact:true}).waitFor()]);
 assert.equal(maxInFlight,1);await second.close();
 // Logout during a pending refresh cannot sign the user back in, even offline.
 logoutStatus=503;
 await page.evaluate(async()=>{const api=await import('/static/app/api.js');const pending=api.refresh();await api.logout().catch(()=>{});await pending;if(api.signedIn())throw new Error('logout race')});
 await page.reload();await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 logoutStatus=200;
 await page.getByLabel('Почта или логин',{exact:true}).fill('test@example.com');await page.getByLabel('Пароль',{exact:true}).fill('test-password');await page.getByRole('button',{name:'Войти',exact:true}).click();await page.getByRole('heading',{name:'Клипы',exact:true}).waitFor();
 // Explicit logout and invalid session must return to authentication.
 await page.evaluate(async()=>{const api=await import('/static/app/api.js');await api.logout()});
 await page.reload();await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 await page.evaluate(()=>localStorage.removeItem('sn-session-signed-out'));
 await context.addCookies(saved.cookies);refreshStatus=401;await page.reload();await page.getByRole('button',{name:'Войти',exact:true}).waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS: persistent session, server/profile recovery, cross-tab rotation, logout, expired session; clips playback, pause, paging, likes, sound, links, mobile layout');
}finally{await browser.close();await new Promise(r=>server.close(r))}
