const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../static');
const artifactDir=process.env.E2E_SCREENSHOTS||fs.mkdtempSync(path.join(require('node:os').tmpdir(),'mango-localization-'));fs.mkdirSync(artifactDir,{recursive:true});
const html=`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">${['styles','trust','social-polish','mobile-layout','reference-density'].map(x=>'<link rel="stylesheet" href="/static/'+x+'.css">').join('')}</head><body><div id="test"></div><script type="module">
import {h,render} from '/static/vendor/preact/index.js';import {useState} from '/static/vendor/preact/hooks.js';
import {useLocale,setLocale} from '/static/app/i18n.js';import {AuthPage} from '/static/app/auth.js';import {LocalizationPanel} from '/static/app/localization.js';import {ForgotPasswordPage,ResetPasswordPage} from '/static/app/accountlinks.js';import {ErrorLine} from '/static/app/ui.js';
window.changeLocale=setLocale;function Harness(){useLocale();const [view,change]=useState('auth');window.showView=change;return view==='editor'?h(LocalizationPanel):view==='forgot'?h(ForgotPasswordPage):view==='reset'?h(ResetPasswordPage):view==='error'?h(ErrorLine,{error:new DOMException('denied','NotAllowedError')}):h(AuthPage)}render(h(Harness),document.querySelector('#test'));window.ready=true;
</script></body></html>`;
(async()=>{
 const calls=[],row={key:'nav.feed',source:'Лента',value:'Feed draft',published_value:'Feed',revision:1,reviewed_revision:0,published_revision:0,updated_at:null};let permissions={edit:true,publish:true};
 const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');if(url.pathname==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(html)}
  if(url.pathname.startsWith('/api/')){let body='';req.on('data',x=>body+=x);req.on('end',()=>{calls.push({path:url.pathname,method:req.method,body});res.setHeader('Content-Type','application/json');
   if(url.pathname==='/api/v1/auth/providers')return res.end(JSON.stringify({local:true,providers:[]}));
   if(url.pathname.endsWith('/auth/qr/start'))return res.end(JSON.stringify({id:'test-code',poll_token:'synthetic',qr_svg:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>',expires_at:new Date(Date.now()+120000).toISOString(),url:'https://example.invalid/'}));
   if(url.pathname.includes('/admin/localization/')){
    if(req.method==='PUT'){row.value=JSON.parse(body).value;row.revision++}else if(req.method==='POST'){if(url.pathname.endsWith('/review'))row.reviewed_revision=row.revision;if(url.pathname.endsWith('/publish')){row.published_revision=row.revision;row.published_value=row.value}}
    return res.end(JSON.stringify({locale:'en',items:[row],permissions}));
   }
   if(url.pathname.includes('/localization/'))return res.end(JSON.stringify({locale:url.pathname.split('/').at(-1),strings:{}}));
   res.end('{}');});return}
  const file=path.resolve(root,url.pathname.replace(/^\/static\//,''));if(!file.startsWith(path.resolve(root)+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
  res.setHeader('Content-Type',file.endsWith('.js')?'text/javascript; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'application/octet-stream');fs.createReadStream(file).pipe(res);
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port,{waitUntil:'networkidle'});await page.waitForFunction(()=>window.ready);await page.locator('.sn-entry-bar select').selectOption('en');
  await page.getByRole('heading',{name:'Sign in to SocialNet',exact:true}).waitFor();await page.getByRole('button',{name:'Sign in',exact:true}).waitFor();
  await page.getByLabel('Email or username',{exact:true}).fill('dark774');
  await page.getByRole('button',{name:'Show password',exact:true}).click();
  assert.equal(await page.locator('[name=password]').getAttribute('type'),'text');
  await page.getByRole('button',{name:'Hide password',exact:true}).click();
  assert.equal(await page.locator('[name=password]').getAttribute('type'),'password');
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(artifactDir,'social-auth-en-'+width+'.png'),fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  await page.setViewportSize({width:320,height:568});
  await page.getByRole('button',{name:'Create account',exact:true}).click();
  await page.getByLabel('I am at least 18 years old',{exact:true}).waitFor();
  assert.equal(await page.locator('.consents input:checked').count(),0);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('input[name=username]').fill('dark774');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByLabel('Email or username',{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.scrollY),0);
  assert.equal(await page.locator('[name=identifier]').inputValue(),'dark774');
  await page.getByRole('button',{name:'QR code',exact:true}).click();await page.getByRole('heading',{name:'QR code sign-in',exact:true}).waitFor();await page.getByRole('img',{name:'Sign-in QR code',exact:true}).waitFor();await page.getByText(/Code valid for \d+ s/).waitFor();await page.getByRole('button',{name:'Sign in another way',exact:true}).click();
  await page.evaluate(()=>showView('forgot'));await page.getByRole('heading',{name:'Password recovery',exact:true}).waitFor();await page.getByLabel('Email',{exact:true}).fill('example@example.org');await page.getByRole('button',{name:'Send link',exact:true}).click();await page.getByText('If this email address is registered, we have sent a link to it. The link expires after a limited time.',{exact:true}).waitFor();assert.equal(JSON.parse(calls.find(x=>x.path.endsWith('/password/forgot')).body).email,'example@example.org');
  await page.evaluate(()=>showView('reset'));await page.getByLabel('New password',{exact:true}).fill('Example-only-new-password');await page.getByRole('button',{name:'Save',exact:true}).click();await page.getByText('Password changed. All sessions have ended.',{exact:false}).waitFor();
  await page.evaluate(()=>showView('error'));await page.getByRole('alert').getByText('Microphone or camera access is denied. Allow access in your app or browser settings.',{exact:true}).waitFor();
  await page.evaluate(()=>showView('editor'));await page.getByRole('heading',{name:'Interface translations',exact:true}).waitFor();await page.getByRole('button',{name:/nav.feed/}).click();const input=page.getByLabel('Translation',{exact:true});await input.fill('Мой перевод {id}');await page.evaluate(()=>changeLocale('ru'));assert.equal(await page.getByLabel('Перевод',{exact:true}).inputValue(),'Мой перевод {id}');await page.evaluate(()=>changeLocale('en'));await page.getByRole('button',{name:'Save draft',exact:true}).click();await page.getByText('Draft saved.',{exact:true}).waitFor();assert.deepEqual(JSON.parse(calls.find(x=>x.method==='PUT').body),{value:'Мой перевод {id}',revision:1});
  await page.getByRole('button',{name:'Confirm review',exact:true}).click();await page.getByText('Review saved.',{exact:true}).waitFor();await page.getByRole('button',{name:'Publish',exact:true}).click();await page.getByText('Translation published.',{exact:true}).waitFor();assert.equal(row.published_value,'Мой перевод {id}');
  for(const width of [1280,390]){await page.setViewportSize({width,height:900});await page.screenshot({path:path.join(artifactDir,'social-editor-en-'+width+'.png'),fullPage:true});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));}
  permissions={edit:false,publish:false};await page.evaluate(()=>showView('auth'));await page.evaluate(()=>showView('editor'));await page.getByRole('button',{name:/nav.feed/}).click();assert.equal(await page.getByRole('button',{name:'Save draft',exact:true}).count(),0);assert.equal(await page.getByRole('button',{name:'Publish',exact:true}).count(),0);assert(await page.getByLabel('Translation',{exact:true}).isDisabled());
  assert.deepEqual(errors,[]);const result={mockApi:true,auth:true,consentsUnchecked:true,qr:true,passwordForms:true,deviceErrors:true,translationDraftPreserved:true,reviewPublish:true,readOnlyControls:true,widths:[1280,390],pageErrors:errors};fs.writeFileSync(path.join(artifactDir,'auth-localization-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
 }finally{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
