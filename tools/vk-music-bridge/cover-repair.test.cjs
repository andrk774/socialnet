const {test}=require('node:test'),assert=require('node:assert/strict'),{repair}=require('./cover-repair.js');
const id='11111111-1111-4111-8111-111111111111';
test('repairs an exact mapped cover without audio transfer or duplicate track creation',async()=>{
 const calls=[],reports=[];
 const totals=await repair({items:[{key:'1_2',has_cover:true},{key:'1_3',has_cover:true},{key:'1_4',has_cover:false}],mapping:{'1_2':id,'1_4':id},user:7,
 get:async path=>{assert.equal(path,'/tracks/'+id);return {uploader_id:7,cover_url:'old'}},download:async key=>{calls.push(key);return 'image'},
 upload:async(path,file,fields)=>{assert.equal(path,'/tracks/'+id+'/cover');assert.equal(file,'image');assert.deepEqual(fields,{upgrade_only:'true'});return {cover_url:'new',cover_width:1200,cover_height:1200}},check(){},report:(t,s)=>reports.push(s)});
 assert.deepEqual(totals,{updated:1,skipped:2,failed:0});assert.deepEqual(calls,['1_2']);assert.match(reports[0],/1200 × 1200/);
});
test('reports downgrade, inaccessible sources and another uploader without blind matching',async()=>{
 let n=0,downloads=0;const notes=[];
 const totals=await repair({items:[1,2,3].map(i=>({key:'1_'+i,has_cover:true})),mapping:{'1_1':id,'1_2':id,'1_3':id},user:7,
 get:async()=>({uploader_id:++n===3?8:7}),download:async()=>{if(++downloads===2)throw Error('expired');return 'image'},upload:async()=>{throw Object.assign(Error('lower'),{status:409})},check(){},report:(t,s)=>notes.push(s)});
 assert.deepEqual(totals,{updated:0,skipped:2,failed:1});assert.equal(downloads,2);assert.match(notes[1],/expired/);
});
test('stops before upload if account changes while downloading',async()=>{
 let stopped=false,uploaded=false;
 await assert.rejects(repair({items:[{key:'1_2',has_cover:true}],mapping:{'1_2':id},user:7,get:async()=>({uploader_id:7}),download:async()=>{stopped=true;return 'image'},upload:async()=>{uploaded=true},check(){if(stopped)throw Error('session changed')},report(){}}),/session changed/);
 assert.equal(uploaded,false);
});
