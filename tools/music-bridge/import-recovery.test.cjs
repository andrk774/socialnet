const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const sample=(key,extra={})=>({key,title:key,artist:'Synthetic',available:true,source_revision:'source1',has_cover:false,playlists:[],playlistOrder:{},...extra});
async function setup(items,shared){
 const storage=shared?.storage||new Map(),receipts=shared?.receipts||new Map(),elements=[],uploads=[],posts=[],audio=[],timers=new Map();
 const fault={cover:0,playlist:0,audio:0,upload:0,inspect:0,lost:false,version:1};let now=1000000,serial=0;
 const create=tag=>{const e={tag,style:{},children:[],append(...a){this.children.push(...a);},setAttribute(){},removeAttribute(){},replaceChildren(){},pause(){},remove(){}};elements.push(e);return e;};
 const error=code=>Object.assign(Error('HTTP '+code),{status:code,retryAfterMs:code===429?60000:0});
 const ctx=vm.createContext({crypto:require('node:crypto').webcrypto,TextEncoder,AbortController,Date:class extends Date{static now(){return now;}},
  URL:{createObjectURL:()=> 'blob:test',revokeObjectURL(){}},setTimeout:f=>{timers.set(++serial,f);return serial;},clearTimeout:id=>timers.delete(id),
  location:{origin:'https://social.example',protocol:'https:',hostname:'social.example'},window:{addEventListener(){}},document:{createElement:create,body:create('body')},
  navigator:{locks:{request:async(n,o,f)=>f({})}},me:()=>({id:7}),confirm:()=>true,prompt:()=>null,
  localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  bridge:async(op,key)=>{if(op==='catalogue')return items.map(t=>({...t}));if(op==='audio'){audio.push(key);if(fault.audio)throw error(fault.audio);}return {size:100};},
  get:async url=>{if(url==='/music/imports/capabilities')return {version:fault.version,features:['playlist_identity','inspect','duplicates']};if(url.startsWith('/music/imports/tracks/')){const t=receipts.get(decodeURIComponent(url.split('/').pop()));if(!t)throw error(404);return t;}return {uploader_id:7};},
  upload:async(url,file,fields)=>{uploads.push({url,fields});if(url==='/tracks'){if(fault.upload)throw error(fault.upload);let t=receipts.get(fields.import_key);if(!t){t={uploader_id:7,id:'11111111-1111-1111-1111-'+String(receipts.size+1).padStart(12,'0')};receipts.set(fields.import_key,t);}if(fault.lost)throw Error('lost reply');return t;}if(fault.cover)throw error(fault.cover);return {};},
  post:async(url,body)=>{if(url==='/music/imports/inspect'){if(fault.inspect)throw error(fault.inspect);return {items:body.items.map(v=>({key:v.key,state:receipts.has(v.key)?'imported':'new',track:receipts.get(v.key)}))};}posts.push({url,body});if(fault.playlist)throw error(fault.playlist);return {id:9};}
 });
 vm.runInContext(fs.readFileSync(__dirname+'/import-queue.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/import-tools.js','utf8'),ctx);
 const body=fs.readFileSync(__dirname+'/auto-import-body.js','utf8').replace(/^  const .*await import.*\r?\n/gm,'');await vm.runInContext(`(async()=>{${body}})()`,ctx);
 return {storage,receipts,uploads,posts,audio,fault,elements,
  state:()=>JSON.parse(storage.get('sn-vk-import-7')||'{}'),
  click:async name=>{const b=elements.find(e=>e.tag==='button'&&e.textContent===name);assert(b,name);await b.onclick();},
  tick:async(ms=60000)=>{now+=ms;const first=timers.entries().next().value;assert(first,'tick scheduled');timers.delete(first[0]);await first[1]();}
 };
}
test('cover failure resumes automatically after panel restart without reuploading audio',async()=>{
 const items=[sample('2_1',{has_cover:true,cover_revision:'c1'})],a=await setup(items);a.fault.cover=503;await a.click('Включить автоперенос');assert.equal(a.state().phases['cover:2_1'].status,'retry');
 const b=await setup(items,a);await b.click('Включить автоперенос');await b.tick();assert.equal(b.uploads.filter(x=>x.url==='/tracks').length,0);assert.equal(b.uploads.filter(x=>x.url.endsWith('/cover')).length,1);assert.equal(b.state().phases['cover:2_1'].status,'done');
});
test('429 waits Retry-After and retries without marking outcome unknown or blocking forever',async()=>{
 const s=await setup([sample('2_1'),sample('2_2')]);s.fault.upload=429;await s.click('Включить автоперенос');assert.equal(s.uploads.length,1);assert.equal(s.storage.has('sn-vk-auto-pending-7'),false);s.fault.upload=0;await s.tick(10000);assert.equal(s.uploads.length,1);await s.tick(50000);assert.equal(s.receipts.size,2);
});
test('403 waits for a changed source revision, then retries',async()=>{
 const items=[sample('2_1')],s=await setup(items);s.fault.audio=403;await s.click('Включить автоперенос');s.fault.audio=0;await s.tick();assert.equal(s.audio.length,1);items[0].source_revision='source2';await s.tick();assert.equal(s.audio.length,2);assert.equal(s.receipts.size,1);
});
test('lost upload response resolves by server receipt without another upload',async()=>{
 const s=await setup([sample('2_1')]);s.fault.lost=true;await s.click('Включить автоперенос');s.fault.lost=false;await s.tick();assert.equal(s.uploads.length,1);assert.equal(s.receipts.size,1);assert.ok(s.state().tracks['2_1']);
});
test('late memberships and order synchronize even when there are no new uploads',async()=>{
 const items=[sample('2_1',{available:false,playlists:['List'],playlistOrder:{List:0}}),sample('2_2',{playlists:['List'],playlistOrder:{List:1}})],s=await setup(items);
 await s.click('Включить автоперенос');assert.equal(s.posts[0].body.track_ids.length,1);items[0].available=true;await s.tick();const p=s.state();assert.deepEqual(Array.from(s.posts.at(-1).body.track_ids),[p.tracks['2_1'],p.tracks['2_2']]);
 items[1].playlists.push('Later');await s.tick();assert.equal(s.posts.at(-1).body.title,'Later');assert.equal(s.uploads.length,2);
});
test('playlist failure resumes independently after all audio has been saved',async()=>{
 const s=await setup([sample('2_1',{playlists:['List']})]);s.fault.playlist=503;await s.click('Включить автоперенос');s.fault.playlist=0;await s.tick();assert.equal(s.posts.length,2);assert.equal(s.uploads.length,1);assert.equal(s.state().phases['playlist:List'].status,'done');
});
test('retries are bounded, manual retry can resume, server capability is mandatory',async()=>{
 const s=await setup([sample('2_1')]);s.fault.upload=503;await s.click('Включить автоперенос');for(let i=0;i<6;i++)await s.tick(200000);assert.equal(s.uploads.length,5);assert.equal(s.state().phases['audio:2_1'].status,'failed');s.fault.upload=0;await s.click('Повторить ошибки');assert.equal(s.receipts.size,1);
 const old=await setup([sample('2_2')]);old.fault.version=0;await old.click('Включить автоперенос');assert.equal(old.uploads.length,0);
});
test('legacy ambiguous upload is never silently resent',async()=>{
 const s=await setup([sample('2_1')]);s.storage.set('sn-vk-auto-pending-7','2_1');await s.click('Включить автоперенос');assert.equal(s.uploads.length,0);assert.equal(s.state().phases['audio:2_1'].code,409);
});

test('preflight makes no uploads and temporary preflight throttling retries with a bound',async()=>{
 const s=await setup([sample('2_1')]);await s.click('Предварительная проверка');assert.equal(s.uploads.length,0);assert.equal(s.posts.length,0);
 const a=await setup([sample('2_1')]);a.fault.inspect=429;await a.click('Включить автоперенос');assert.equal(a.uploads.length,0);assert.equal(a.state().phases.preparation.status,'retry');
 a.fault.inspect=0;await a.tick(10000);assert.equal(a.uploads.length,0);await a.tick(50000);assert.equal(a.uploads.length,1);
 const b=await setup([sample('2_2')]);b.fault.inspect=503;await b.click('Включить автоперенос');for(let i=0;i<4;i++)await b.tick(200000);assert.equal(b.uploads.length,0);assert.equal(b.state().phases.preparation.status,'failed');
});

test('canonical playlist rename uses same import key and same-title sources use distinct keys',async()=>{
 const items=[sample('2_1',{playlistSources:{'vk:2_1':{title:'Same',position:0}}}),sample('2_2',{playlistSources:{'vk:2_2':{title:'Same',position:0}}})],s=await setup(items);
 await s.click('Включить автоперенос');assert.equal(s.posts.length,2);assert.notEqual(s.posts[0].body.import_key,s.posts[1].body.import_key);
 items[0].playlistSources['vk:2_1'].title='Renamed';await s.tick();assert.equal(s.posts.length,3);assert.equal(s.posts[2].body.import_key,s.posts[0].body.import_key);assert.equal(s.posts[2].body.title,'Renamed');assert.equal(s.uploads.length,2);
});

test('restart retains an explicit skipped cover and never substitutes source for a missing custom file',async()=>{
 const items=[sample('2_1',{has_cover:true,cover_revision:'vk-cover'})],a=await setup(items);await a.click('Включить автоперенос');
 let saved=a.state();saved.phases['cover:2_1']={status:'done',revision:'skip'};a.storage.set('sn-vk-import-7',JSON.stringify(saved));
 const b=await setup(items,a);await b.click('Включить автоперенос');assert.equal(b.uploads.length,0);
 saved=b.state();saved.phases['cover:2_1']={status:'retry',revision:'custom:chosen-file',next:0};b.storage.set('sn-vk-import-7',JSON.stringify(saved));
 const c=await setup(items,b);await c.click('Включить автоперенос');assert.equal(c.uploads.length,0);assert.equal(c.state().phases['cover:2_1'].code,422);
});
