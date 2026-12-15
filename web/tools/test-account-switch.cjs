const path=require('node:path'),fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(__dirname,'../static');
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<div id="app"></div>');return;}
 const file=path.resolve(root,'.'+url.pathname.replace(/^\/static/,''));if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return;}
 try{
   res.setHeader('Content-Type','text/javascript');
   res.end(fs.readFileSync(file));
 }catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH});
 try{
  const context=await browser.newContext();
  const page=await context.newPage(),other=await context.newPage();
  page.setDefaultTimeout(6000);
  const base='http://127.0.0.1:'+server.address().port;
  await page.goto(base);
  await other.goto(base);
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await other.evaluate(async()=>{window.api=await import('/static/app/api.js');window.oldPage=true});
  await page.evaluate(async()=>{
    const {h,render}=await import('/static/vendor/preact/index.js');
    const {AccountSwitcher}=await import('/static/app/accountswitcher.js');
    const {setMe}=await import('/static/app/session.js');
    const {savedRoutes}=await import('/static/app/offline.js');
    const cache=await caches.open('sn-offline-routes');
    await cache.put('/offline/routes/abc.json',new Response(JSON.stringify({route:{owner_id:1,id:'abc'}})));
    setMe({id:2});if((await savedRoutes()).length)throw Error('Shared legacy route visible');
    setMe({id:1});if((await savedRoutes()).length!==1)throw Error('Migration failed');
    setMe({id:2});if((await savedRoutes()).length)throw Error('Shared route visible');
    const user={id:2,username:'beta',first_name:'Beta',last_name:'Two',email:'example@example.org'};
    localStorage.setItem('sn-known-profiles',JSON.stringify([{...user,id:1,username:'alpha'}]));
    window.fetch=async(url,options)=>{
      if(url.endsWith('providers'))return Response.json({local:true,providers:[{id:'mango',url:'/api/v1/auth/oidc/mango/start',label:'Mango'}]});
      if(url.endsWith('login'))return Response.json({mfa_required:true,mfa_token:'fixture'});
      if(url.endsWith('verify'))return Response.json({access_token:'synthetic-test-session'});
      throw Error(url);
    };
    render(h(AccountSwitcher,{user}),document.getElementById("app"));
  });
  await page.getByText('@alpha').click();
  await page.getByText('Mango').waitFor();
  assert.equal(await page.getByText('Mango').getAttribute('href'),'/api/v1/auth/oidc/mango/start?switch=1');
  assert.equal(await page.evaluate(()=>localStorage.getItem('sn-known-profiles').includes('email')),false);
  await page.locator('input[type=email]').fill('test@example.com');
  await page.locator('input[type=password]').fill('fixture');
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await page.locator('input[autocomplete=one-time-code]').fill('123456');
  assert.equal(await other.evaluate(()=>window.oldPage),true);
  await page.getByRole('button',{name:'Войти',exact:true}).click();
  await other.waitForFunction(()=>!window.oldPage,null,{timeout:5000});
  assert.equal(await other.evaluate(()=>localStorage.getItem('sn-offline-owner')),null);
  assert.deepEqual(errors,[]);
  console.log('PASS: synthetic profile picker, provider switch, MFA, cross-tab reload, per-owner offline route migration');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;server.close();});
