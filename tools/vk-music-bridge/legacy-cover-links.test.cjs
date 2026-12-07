const {test}=require('node:test'),assert=require('node:assert/strict');
const {restore}=require('./legacy-cover-links.js');
const crypto=require('node:crypto');global.crypto=crypto.webcrypto;
const id='11111111-1111-4111-8111-111111111111';
const source={key:'2_1',artist:'Artist',title:'Song',has_cover:true,available:true};
const own={id,uploader_id:7,artist:'Artist',title:'Song'};
function fixture(state='imported'){
 const calls=[],mapping={},saved=[];
 return {calls,mapping,saved,options:{items:[source],mapping,user:7,features:['source_hash_restore'],check(){},report(){},save:(...v)=>saved.push(v),
 get:async path=>{calls.push(path);return {items:[own],next_cursor:null};},
 download:async key=>{calls.push('download:'+key);return new Blob(['source bytes']);},
 post:async(path,body)=>{calls.push({path,body});return {key:'vk:2_1',state,track:state==='imported'?own:undefined};}}};
}
test('restore downloads candidate once, sends only hash and saves server identity',async()=>{
 const f=fixture(),r=await restore(f.options);assert.equal(r.restored,1);assert.equal(f.mapping['2_1'],id);
 const req=f.calls.find(v=>v.path);assert.equal(req.path,'/music/imports/restore');
 assert.equal(req.body.source_sha256,crypto.createHash('sha256').update('source bytes').digest('hex'));
 assert.deepEqual(Object.keys(req.body).sort(),['artist','key','source_sha256','title']);assert.equal(f.saved.length,1);
});
test('labels alone and ambiguous hashes cannot establish identity',async()=>{
 for(const state of ['missing','ambiguous']){const f=fixture(state),r=await restore(f.options);assert.equal(r.restored,0);assert.equal(f.saved.length,0);assert.ok(r.reasons[source.key]);}
});
test('foreign files, unavailable sources and old server cause no download or restore',async()=>{
 for(const change of [f=>f.options.get=async()=>({items:[{...own,uploader_id:8}]}),f=>f.options.items=[{...source,available:false}],f=>f.options.features=[]]){
  const f=fixture();change(f);await restore(f.options);assert.ok(!f.calls.some(v=>typeof v==='string'&&v.startsWith('download:')));assert.equal(f.saved.length,0);
 }
});
test('pagination reads numeric before cursor and detects repeated cursor',async()=>{
 const f=fixture();let n=0;f.options.get=async path=>{assert.match(path,n++?/before=12/:/limit=50/);return n===1?{items:[],next_cursor:12}:{items:[own]};};
 assert.equal((await restore(f.options)).restored,1);
 f.options.mapping={};f.options.get=async()=>({items:[],next_cursor:12});await assert.rejects(restore(f.options),/библиотеку/);
});
test('account switch or cancellation after download prevents restore',async()=>{
 const f=fixture();let cancelled=false;f.options.download=async()=>{cancelled=true;return new Blob(['x']);};f.options.check=()=>{if(cancelled)throw Error('cancelled');};
 await assert.rejects(restore(f.options),/cancelled/);assert.equal(f.saved.length,0);assert.ok(!f.calls.some(v=>v.path));
});
test('restored track must belong to current user',async()=>{
 const f=fixture();f.options.post=async()=>({key:'vk:2_1',state:'imported',track:{...own,uploader_id:8}});
 const r=await restore(f.options);assert.equal(r.restored,0);assert.equal(f.saved.length,0);
});
test('player album artwork uses largest supplied source without URL rewriting',()=>{
 require('./core.js');const c=global.SocialnetVK;
 const t=c.track({id:1,owner_id:2,title:'Song',artist:'Artist',cover:'https://a.userapi.com/small.jpg?size=68x68',album:{thumb:{photo_600:'https://a.userapi.com/large.jpg?sig=original',photo_1200:'https://evil.test/large.jpg'}}});
 assert.equal(t.cover,'https://a.userapi.com/large.jpg?sig=original');assert.equal(t.cover_width,600);
});
