const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 const data={autoSource:{tabId:7,until:Date.now()+100000}},calls=[];
 const chrome={runtime:{id:'test',onMessage:{addListener(){}}},tabs:{onUpdated:{addListener(){}},reload:async()=>calls.push('reload')},storage:{session:{get:async()=>data,set:async o=>Object.assign(data,o),remove:async k=>delete data[k]}},scripting:{executeScript:async()=>calls.push('observe')}};
 const ctx=vm.createContext({AudioDownloadHistory:{check:async()=>null,start:async(key,o)=>({id:await chrome.downloads.download(o)})},chrome,core:{vkPage:u=>u==='https://vk.ru/'},writes:Promise.resolve(),networkAudio:async()=>calls.push('network'),Date});
 const local={};chrome.storage.local={get:async()=>local,set:async o=>Object.assign(local,o),remove:async k=>delete local[k]};ctx.URL=URL;ctx.SocialnetVK=ctx.core;
 vm.runInContext(fs.readFileSync(__dirname+'/checkpoints.js','utf8'),ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/queue-control.js','utf8'),ctx);
 const sender={id:'test',frameId:0,url:'https://vk.ru/',tab:{id:7}};
 return {data,calls,run:(m,s=sender)=>ctx.queueCommand(m,s)};
}
test('observation is prepared before attempt checkpoint',async()=>{const s=setup();await s.run({op:'trackPrepare',key:'1_2'});assert.deepEqual(s.calls,['network','observe','observe']);assert.equal(s.data['trackAttempt:7'].key,'1_2');});
test('reload only once and progress survives',async()=>{const s=setup();await s.run({op:'queueSave',queue:{keys:['1_1','1_2'],index:1,results:['done'],retried:[]}});assert.equal((await s.run({op:'queueReload',key:'1_2'})).retry,true);assert.equal((await s.run({op:'queueReload',key:'1_2'})).retry,false);assert.equal(s.data['musicQueue:7'].index,1);assert.equal(s.data['musicQueue:7'].resume,true);assert.equal(s.calls.filter(x=>x==='reload').length,1);});
test('other tabs cannot use queue and stop clears checkpoint',async()=>{const s=setup();await assert.rejects(s.run({op:'queueGet'},{id:'test',frameId:0,url:'https://vk.ru/',tab:{id:8}}));await s.run({op:'queueSave',queue:{keys:['1_1'],index:0}});await s.run({op:'queueStop'});assert.equal(s.data['musicQueue:7'],undefined);});
