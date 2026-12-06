const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
function boot(data){const c=vm.createContext({URL,Date,chrome:{storage:{local:{get:async()=>data,set:async o=>Object.assign(data,o),remove:async k=>delete data[k]}}}});vm.runInContext(fs.readFileSync(__dirname+'/core.js','utf8'),c);vm.runInContext(fs.readFileSync(__dirname+'/checkpoints.js','utf8'),c);return c.VKCheckpoint;}
test('5000-item queue survives worker/browser recreation without media URLs or grants',async()=>{
 const data={},keys=Array.from({length:5000},(_,i)=>'2_'+i),a=boot(data);
 await a.save({keys,index:1234,retried:['2_4'],results:['2_1: error https://cdn.invalid/file?secret=hidden'],url:'https://cdn.invalid/token',allowed:{tabId:9}},'https://vk.ru/audios2?private=value');
 const b=boot(data),saved=await b.read();assert.equal(saved.keys.length,5000);assert.equal(saved.index,1234);assert.equal(saved.source,'https://vk.ru/audios2');assert(!JSON.stringify(data).includes('secret'));assert(!JSON.stringify(data).includes('allowed'));assert(!JSON.stringify(data).includes('private=value'));await b.clear();assert.equal(await b.read(),null);
});
test('malformed or oversized queue cannot corrupt the saved checkpoint',async()=>{
 const a=boot({});await assert.rejects(a.save({keys:['2_1','2_1'],index:1},'https://vk.ru/'));await assert.rejects(a.save({keys:['bad'],index:0},'https://vk.ru/'));await assert.rejects(a.save({keys:['2_1'],index:2},'https://vk.ru/'));await assert.rejects(a.save({keys:Array.from({length:5001},(_,i)=>'2_'+i),index:0},'https://vk.ru/'));await assert.rejects(a.save({keys:[],index:0},'https://evil.invalid/'));
});
