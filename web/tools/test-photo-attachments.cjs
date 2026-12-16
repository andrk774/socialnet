// Run after make web. The local browser routes never contact a real account.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const origin='http://127.0.0.1:57320',root=path.resolve(__dirname,'../static');
const png={name:'screen.PNG',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')};
const doc={name:'notes.txt',mimeType:'text/plain',buffer:Buffer.from('notes')};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function check(browser,width){
 const page=await browser.newPage({viewport:{width,height:820},colorScheme:width<400?'dark':'light'});
 const errors=[],submitted=[],uploads=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.setDefaultTimeout(6000);
 let preview=0;
 const photo=id=>({id,url:'/icon.svg',thumb_url:'/icon.svg',archived:false});
 await page.route('**/*',async r=>{
  const req=r.request(),url=new URL(req.url()),k=url.pathname;
  if(url.origin!==origin)return r.abort();
  if(k==='/')return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="ru"><meta charset="utf-8"><link rel="stylesheet" href="/styles.css"><main id="root"></main></html>'});
  if(k==='/api/v1/photos'&&url.searchParams.get('view')==='profile'){
   preview++;
   return r.fulfill({json:{items:[photo('fresh-'+preview),{...photo('hidden'),album_id:9}]}});
  }
  if(req.method()==='POST'&&['/api/v1/media','/api/v1/documents'].includes(k)){
   const body=req.postDataBuffer().toString('latin1'),image=k.endsWith('/media');
   const purpose=body.match(/name="purpose"\r\n\r\n(\w+)/)?.[1];
   const id=String(uploads.push([image?'media':'documents',purpose]));
   if(body.includes('bad.docx'))return r.fulfill({status:415,json:{error:{code:'unsupported_type',message:'supported: PDF, DOC(X)'}}});
   await sleep(image?150:410);
   return r.fulfill({status:201,json:image?photo(id):{id,title:'notes',ext:'txt',size:5,url:'/notes.txt'}});
  }
  if(k==='/api/v1/posts'&&req.method()==='POST'){submitted.push(req.postDataJSON());return r.fulfill({status:201,json:{id:101}})}
  if(k.startsWith('/api/'))return r.fulfill({json:{items:[],data:{},revision:1,next_cursor:null}});
  const f=path.resolve(root,'.'+k);
  if(f.startsWith(root+'/')&&fs.existsSync(f))return r.fulfill({path:f});
  return r.fulfill({status:404});
 });
 await page.goto(origin);
 await page.evaluate(async()=>{
  const {h,render}=await import('/vendor/preact/index.js'),{setMe}=await import('/app/session.js');
  const {Composer}=await import('/app/posts.js'),{ProfileMedia}=await import('/app/profilemedia.js');
  const {CommentExtras,emptyDraft}=await import('/app/commenttools.js');
  const {useChatFiles,ChatFileDraft}=await import('/app/chatfiles.js');
  const {ErrorToasts}=await import('/app/ui.js');
  setMe({id:1,first_name:'Test',username:'fixture',permissions:[]});
  localStorage.setItem("sn-photo-albums-1","[9]");
  function Chat(){
   const files=useChatFiles(11);window.references=files.references;
   return h('div',{},[h('input',{id:'chat',type:'file',multiple:true,onChange:e=>files.add([...e.currentTarget.files],'document',0)}),h(ChatFileDraft,{files})]);
  }
  window.draft=emptyDraft();
  const mount=()=>render(h('div',{},[h(ErrorToasts),h(Composer,{onPosted:()=>{}}),h(ProfileMedia,{id:1}),h(CommentExtras,{value:window.draft,onChange:v=>{window.draft=v;mount()}}),h(Chat)]),document.querySelector('#root'));
  mount();
 });
 const q=s=>page.locator(s).first();
 await q('#profile-tab-photos').click();
 await q('.profile-photo-card').waitFor();
 assert.equal(await page.locator('.profile-photo-card').count(),1);
 const files=q('input[type=file][accept*=".pdf"]'),send=q('button[type=submit].primary');
 await files.setInputFiles([png,doc]);
 await q('.sn-photo-pending img').waitFor();
 assert(await send.isDisabled());
 await q('.sn-photo-pending').waitFor({state:'detached'});
 assert(await send.isDisabled(),'cannot lose a slower document during a mixed upload');
 await page.waitForFunction(()=>!document.querySelector('button[type=submit].primary').disabled);
 assert.equal(preview,2);
 await send.click();await page.waitForFunction(()=>document.querySelectorAll('.composer-photos li').length===0);
 assert.deepEqual(submitted[0].photo_ids,['1']);
 assert.deepEqual(submitted[0].document_ids,['2']);
 await page.getByRole('button',{name:'Файл',exact:true}).last().click();
 await page.locator('dialog[open] input[type=file]').setInputFiles({...png,name:'mobile.png',mimeType:'application/octet-stream'});
 await page.waitForFunction(()=>window.draft.photos.length===1);
 assert.equal(await page.evaluate(()=>window.draft.documents.length),0);
 await page.getByRole('button',{name:'Закрыть вложения'}).click();
 await page.waitForFunction(()=>document.querySelector('dialog[open]')===null);
 assert.equal(preview,3);
 await q('#chat').setInputFiles([{...png,name:'clipboard'},doc]);
 await q('.chat-file-card img').waitFor();
 await page.waitForFunction(()=>document.querySelectorAll('.chat-file-card[aria-busy=false]').length===2);
 assert.deepEqual(await page.evaluate(()=>window.references()),[{kind:'photo',id:'4'},{kind:'document',id:'5'}]);
 assert.deepEqual(uploads,[['media','photo'],['documents',undefined],['media','photo'],['media','message'],['documents',undefined]]);
 assert.equal(preview,3,'private uploads must stay out of profile photos');
 await files.setInputFiles({...doc,name:'bad.docx'});
 const popup=q('.sn-error-popup');await popup.waitFor();
 assert.match(await popup.innerText(),/Проверьте формат/);
 assert.doesNotMatch(await popup.innerText(),/supported:/);
 const dispatch=async(kind,file)=>q('.composer textarea').evaluate((el,[kind,file])=>{
   const dt=new DataTransfer();
   if(file)dt.items.add(new File(['x'],'capture.png',{type:'image/png'}));
   else dt.setData('text/plain','body');
   const event=kind==='paste'?new ClipboardEvent(kind,{bubbles:true,cancelable:true,clipboardData:dt}):new DragEvent(kind,{bubbles:true,cancelable:true,dataTransfer:dt});
   el.dispatchEvent(event);return event.defaultPrevented;
 },[kind,file]);
 assert.equal(await dispatch('paste',false),false);
 assert.equal(await dispatch('paste',true),true);
 await q('.sn-photo-pending img').waitFor();
 await q('.sn-photo-pending').waitFor({state:'detached'});
 assert.equal(await dispatch('dragover',true),true);
 assert.equal(await page.locator('[data-sn-drop]').count(),1);
 assert.equal(await dispatch('drop',true),true);
 await q('.sn-photo-pending img').waitFor();
 await q('.sn-photo-pending').waitFor({state:'detached'});
 assert.equal(await page.locator('[data-sn-drop]').count(),0);
 assert.equal(await page.locator('.composer-photos li').count(),2);
 assert.deepEqual(errors,[]);
 await page.close();
 console.log('PASS',width,'mixed post, preview refresh, hidden album, comment, private photo, localized error');
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try {for(const width of [1280,375])await check(b,width)}finally{await b.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
