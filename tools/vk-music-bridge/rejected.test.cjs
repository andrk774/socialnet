const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('./core.js');
test('rejecting a candidate clears its association and prevents recollection',async()=>{
 const state={};let listener;
 const chrome={runtime:{id:'x',getURL:p=>'chrome-extension://x/'+p,onMessage:{addListener:f=>listener=f},onConnect:{addListener(){}}},storage:{session:{get:async k=>typeof k==='string'?{[k]:state[k]}:Object.fromEntries(k.map(n=>[n,state[n]])),set:async x=>Object.assign(state,x)}}};
 const ctx=vm.createContext({chrome,VKCatalogue:require('./test-runtime.cjs').catalogue(chrome),SocialnetVK:global.SocialnetVK,importScripts(){},URL,AbortController,setTimeout,clearTimeout});vm.runInContext(fs.readFileSync(__dirname+'/background.js','utf8'),ctx);
 const send=m=>new Promise(resolve=>listener(m,{id:'x',url:'chrome-extension://x/popup.html'},resolve));
 const item={key:'1_2',title:'A',artist:'B',url:'https://psv4.vkuseraudio.ru/song.mp3'};
 await send({op:'collect',items:[item]});assert.ok(state.catalogue[0].url);
 await send({op:'rejectAudio',key:item.key,url:item.url});assert.equal(state.catalogue[0].url,null);
 await send({op:'collect',items:[item]});assert.equal(state.catalogue[0].url,null);
 assert.deepEqual(Array.from((await send({op:'rejectedAudio',key:item.key})).urls),[item.url]);
 await send({op:'collect',items:[{...item,url:'https://psv4.vkuseraudio.ru/other.mp3'}]});assert.ok(state.catalogue[0].url.endsWith('other.mp3'));
});
