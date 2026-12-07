const {test}=require('node:test'),assert=require('node:assert/strict');
const {connect}=require('./import-session.js');
function fixture(){
 let id=7,valid=true;const writes=[];
 return {api:{refresh:async()=>valid,get:async path=>path==='/users/me'?{id}:{path},post:async(...args)=>writes.push(args),upload:async(...args)=>writes.push(args)},
 change:value=>id=value,logout:()=>valid=false,writes};
}
test('bundled site session is discovered through authenticated API without session.js singleton',async()=>{
 const f=fixture(),session=await connect(f.api);
 assert.equal(session.me().id,7);assert.deepEqual(await session.get('/tracks/a'),{path:'/tracks/a'});
 await session.upload('/tracks/a/cover','image',{upgrade_only:'true'});
 assert.equal(f.writes.length,1);
});
test('account switch prevents cover upload and invalidates transfer identity',async()=>{
 const f=fixture(),session=await connect(f.api);f.change(8);
 await assert.rejects(session.upload('/tracks/a/cover','image'),/изменился/);
 assert.equal(f.writes.length,0);assert.equal(session.me(),null);
});
test('logout prevents mutations and opening a signed-out import',async()=>{
 const f=fixture(),session=await connect(f.api);f.logout();
 await assert.rejects(session.post('/tracks','data'),/войдите/);
 await assert.rejects(connect(f.api),/войдите/);assert.equal(f.writes.length,0);
});
test('network failure never causes an upload or becomes a false sign-in message',async()=>{
 const f=fixture(),session=await connect(f.api);f.api.refresh=async()=>{throw Error('Network unavailable');};
 await assert.rejects(session.upload('/tracks/a/cover','image'),/Network unavailable/);
 assert.equal(f.writes.length,0);
});
