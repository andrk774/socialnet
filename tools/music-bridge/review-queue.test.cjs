const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('selected direct transfer imports without preview and reuses saved audio',async()=>{
 const s=await setup();await s.click('Перенести выбранные в socialnet');assert.equal(s.uploads.length,1);assert.ok(s.posts.some(p=>p.path==='/music/imports/playlists'));await s.click('Перенести выбранные в socialnet');assert.equal(s.uploads.length,1);
});
test('deselected and unavailable tracks are never uploaded',async()=>{
 const s=await setup();await s.click('Снять выбор');await s.click('Перенести выбранные в socialnet');assert.equal(s.uploads.length,0);const u=await setup({available:false});await u.click('Выбрать доступные');await u.click('Перенести выбранные в socialnet');assert.equal(u.uploads.length,0);
});
test('direct transfer cover failure retries cover without another track',async()=>{
 const s=await setup({cover:true});await s.click('Перенести выбранные в socialnet');assert.equal(s.uploads.filter(x=>x.path==='/tracks').length,1);s.fix();await s.click('Повторить ошибки');assert.equal(s.uploads.filter(x=>x.path==='/tracks').length,1);assert.equal(s.uploads.filter(x=>x.path.endsWith('/cover')).length,2);
});
test('direct transfer does not duplicate an unknown upload outcome',async()=>{
 const s=await setup({fail:true});await s.click('Перенести выбранные в socialnet');s.fix();await s.click('Перенести выбранные в socialnet');assert.equal(s.uploads.length,1);assert.equal(JSON.parse(s.storage.get('sn-vk-import-7')).phases['audio:2_1'].status,'retry');
});
async function setup({fail=false,cover=false,available=true,coverRepair=false,serverReceipt=null}={}){
 const storage=new Map(),elements=[],uploads=[],posts=[];
 const file={size:100,type:'audio/mpeg'},item={key:'2_1',title:'Song',artist:'Artist',available,has_cover:cover,playlists:['List'],playlistOrder:{List:0}};
 let failure=fail,coverFailure=cover,receipt=serverReceipt;
 const create=tag=>{const e={tag,style:{},children:[],append(...a){this.children.push(...a);},setAttribute(){},removeAttribute(){},replaceChildren(){this.children=[];},pause(){},remove(){}};elements.push(e);return e;};
 const ctx=vm.createContext({crypto:require('node:crypto').webcrypto,TextEncoder,SocialnetLegacyCoverLinks:require('./legacy-cover-links.js'),SocialnetCoverRepair:require('./cover-repair.js'),setTimeout:()=>1,clearTimeout(){},Date,AbortController,Error,JSON,Map,Set,Object,Number,URL:{createObjectURL:()=> 'blob:test',revokeObjectURL:()=>{}},location:{origin:'https://social.example',protocol:'https:',hostname:'social.example'},window:{addEventListener(){}},document:{createElement:create,body:create('body')},navigator:{locks:{request:async(n,o,f)=>f({})}},me:()=>({id:7}),localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},confirm:()=>true,prompt:()=>null,
 bridge:async op=>op==='catalogue'?[item]:file,
 get:async path=>{if(path==='/music/imports/capabilities')return {version:1,features:['playlist_identity','inspect','duplicates']};if(path.startsWith('/music/imports/tracks/')){if(receipt)return receipt;throw Object.assign(Error('missing'),{status:404});}return {owner_id:7,uploader_id:7,cover_url:'old'};},post:async(path,body)=>{if(path==='/music/imports/inspect')return {items:body.items.map(v=>{const track=receipt||(v.track_id?{id:v.track_id,uploader_id:7}:null);return {key:v.key,state:track?'imported':'new',track};})};posts.push({path,body});return{id:9};},
 upload:async(path,f,fields)=>{uploads.push({path,file:f,fields});if(path==='/tracks')receipt={uploader_id:7,id:'11111111-1111-1111-1111-111111111111'};if(failure)throw Error('network');if(path.endsWith('/cover')&&coverFailure)throw Error('cover failed');return{id:'11111111-1111-1111-1111-111111111111',...(coverRepair?{cover_url:'new',cover_width:1200,cover_height:1200}:{})};}});
 vm.runInContext(fs.readFileSync(__dirname+'/import-queue.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/import-tools.js','utf8'),ctx);
 const body=fs.readFileSync(__dirname+'/auto-import-body.js','utf8').replace(/^  const .*await import.*\r?\n/gm,'');
 await vm.runInContext(`(async()=>{${body}})()`,ctx);
 const click=async name=>{const b=elements.find(e=>e.tag==='button'&&e.textContent===name);assert.ok(b,name);await b.onclick();};
 const verify=async()=>{await click('Загрузить для прослушивания');const a=elements.find(e=>e.tag==='audio');a.onplaying();const c=elements.find(e=>e.type==='checkbox');c.checked=true;c.onchange();};
 return{storage,elements,uploads,posts,file,click,verify,fix:()=>{failure=false;coverFailure=false;}};
}
test('review required; uploads previewed bytes and does not duplicate on retry',async()=>{
 const s=await setup();assert.equal(s.uploads.length,0);
 await s.click('Повторить перенос');assert.equal(s.uploads.length,0);
 await s.verify();await s.click('Перенести подтверждённые');
 assert.equal(s.uploads.length,1);assert.equal(s.uploads[0].file,s.file);
 await s.click('Повторить перенос');assert.equal(s.uploads.length,1);
 assert.ok(s.posts.some(p=>p.path==='/music/imports/playlists'));
});
test('unknown upload result resolves server receipt without another upload',async()=>{
 const s=await setup({fail:true});await s.verify();await s.click('Перенести подтверждённые');
 assert.equal(JSON.parse(s.storage.get('sn-vk-import-7')).phases['audio:2_1'].status,'retry');s.fix();await s.click('Повторить перенос');assert.equal(s.uploads.length,1);
});
test('cover retry keeps saved track and queue clear preserves history',async()=>{
 const s=await setup({cover:true});await s.verify();await s.click('Перенести подтверждённые');s.fix();await s.click('Повторить ошибки');
 assert.equal(s.uploads.filter(x=>x.path==='/tracks').length,1);assert.equal(s.uploads.filter(x=>x.path.endsWith('/cover')).length,2);
 await s.click('Очистить очередь');assert.ok(s.storage.has('sn-vk-import-7'));
 await s.click('Очистить историю переноса');assert.equal(s.storage.has('sn-vk-import-7'),false);
});
test('playlist order belongs to each playlist and survives partial rescans',()=>{
 require('./core.js');const c=global.SocialnetVK;
 const a=c.track([1,2,null,'A','X']),b=c.track([2,2,null,'B','X']);
 let list=c.merge([], [a,b], 'One');list=c.merge(list,[b,a],'Two');list=c.merge(list,[b],'One');
 assert.equal(list[0].playlistOrder.One,0);assert.equal(list[1].playlistOrder.One,1);
 assert.equal(list[0].playlistOrder.Two,1);assert.equal(list[1].playlistOrder.Two,0);
});
test('explicit automatic mode downloads and imports without preview; restart deduplicates',async()=>{
 const s=await setup();await s.click('Включить автоперенос');assert.equal(s.uploads.length,1);assert.equal(s.uploads[0].file,s.file);
 await s.click('Остановить автоперенос');await s.click('Включить автоперенос');assert.equal(s.uploads.length,1);
});
test('automatic mode leaves unavailable records alone',async()=>{
 const s=await setup({available:false});await s.click('Включить автоперенос');assert.equal(s.uploads.length,0);
});
test('automatic mode does not retry uncertain uploads',async()=>{
 const s=await setup({fail:true});await s.click('Включить автоперенос');s.fix();await s.click('Включить автоперенос');assert.equal(s.uploads.length,1);
});
test('cover repair button updates saved track even when audio is unavailable',async()=>{
 const s=await setup({cover:true,available:false,coverRepair:true});s.fix();
 s.storage.set('sn-vk-import-7',JSON.stringify({tracks:{'2_1':'11111111-1111-1111-1111-111111111111'},playlists:{}}));
 await s.click('Обновить обложки перенесённых треков');
 assert.equal(s.uploads.length,1);assert.match(s.uploads[0].path,/\/tracks\/.*\/cover$/);
 assert.equal(s.uploads[0].fields.upgrade_only,'true');assert.equal(s.posts.length,0);
 assert.ok(s.elements.some(e=>String(e.textContent).includes('1200 × 1200')));
});
test('cover repair restores a server receipt after browser import history is lost',async()=>{
 const id='11111111-1111-1111-1111-111111111111';
 const s=await setup({cover:true,available:false,coverRepair:true,serverReceipt:{id,uploader_id:7}});s.fix();
 await s.click('Обновить обложки перенесённых треков');
 assert.equal(s.uploads.length,1);assert.equal(s.uploads[0].path,`/tracks/${id}/cover`);
 assert.equal(JSON.parse(s.storage.get('sn-vk-import-7')).tracks['2_1'],id);
});
