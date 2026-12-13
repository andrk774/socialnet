const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('./core.js');
const aac=Uint8Array.from([255,241,80,128,1,63,252,0,0,255,241,80,128,1,63,252,0,0]);
async function transfer(data){
 let connected,receive;
 const stored={allowed:{tabId:7,origin:'http://localhost:8080',until:Date.now()+60000},catalogue:[{key:'1_2',url:'https://psv4.vkuseraudio.ru/song.mp3'}]};
 const chrome={runtime:{id:'test',onMessage:{addListener(){}},onConnect:{addListener:f=>connected=f}},storage:{session:{get:async k=>({[k]:stored[k]})}}};
 const messages=[];
 const result=new Promise(resolve=>{
  const ctx={chrome,VKCatalogue:require('./test-runtime.cjs').catalogue(chrome),SocialnetVK:global.SocialnetVK,importScripts(){},URL,Uint8Array,AbortController,setTimeout,clearTimeout,btoa:s=>Buffer.from(s,'binary').toString('base64'),fetch:async()=>new Response(data,{headers:{'content-type':'audio/mpeg'}})};
  vm.runInNewContext(fs.readFileSync(__dirname+'/background.js','utf8'),ctx);
  connected({name:'vk-audio',sender:{id:'test',frameId:0,url:'http://localhost:8080/music',tab:{id:7}},onMessage:{addListener:f=>receive=f},onDisconnect:{addListener(){}},postMessage:m=>{messages.push(m);if(m.type==='chunk')queueMicrotask(()=>receive({op:'ack'}));else resolve(m);}});
 });
 receive({op:'audio',key:'1_2'});return {result:await result,messages};
}
test('direct transfer reports AAC bytes, extension and MIME instead of MP3 header',async()=>{
 const {result,messages}=await transfer(aac);
 assert.equal(result.type,'done');assert.equal(result.ext,'aac');assert.equal(result.mime,'audio/aac');assert.equal(result.bytes,aac.length);
 assert.deepEqual(Buffer.concat(messages.filter(m=>m.type==='chunk').map(m=>Buffer.from(m.data,'base64'))),Buffer.from(aac));
});
test('non-audio response cannot complete a transfer even when served as MP3',async()=>{
 const {result}=await transfer(new TextEncoder().encode('<html>error page</html>'));
 assert.equal(result.type,'error');
});
test('manual downloads save AAC with unchanged bytes and reject a truncated file',async()=>{
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{replaceChildren(){},append(){}});return elements.get(id);};
 let data=aac;const saves=[],blobs=[];
 class BlobURL extends URL{static createObjectURL(blob){blobs.push(blob);return 'blob:test';}static revokeObjectURL(){}}
 const context=vm.createContext({SocialnetVK:global.SocialnetVK,URL:BlobURL,URLSearchParams,location:{search:''},window:{addEventListener(){}},navigator:{locks:{request:async(n,o,fn)=>fn({})}},Uint8Array,Blob,AbortController,setTimeout,clearTimeout,document:{getElementById:get},chrome:{downloads:{search:async()=>[{state:'complete'}],cancel:async()=>{},download:async o=>{saves.push(o);return 1;}},storage:{onChanged:{addListener(){}},session:{get:async()=>({}),set:async()=>{}}}},fetch:async()=>new Response(data,{headers:{'content-type':'audio/mpeg'}})});
 vm.runInContext(fs.readFileSync(__dirname+'/downloads.js','utf8'),context);await Promise.resolve();
 const pick=()=>vm.runInContext("rows=[{url:'https://psv4.vkuseraudio.ru/a.mp3',title:'Fixture',base:'fixture',kind:'audio',box:{checked:true}}]",context);
 pick();await get('save').onclick();assert.equal(saves[0].filename,'socialnet-music/fixture.aac');assert.equal(blobs[0].type,'audio/aac');assert.deepEqual(new Uint8Array(await blobs[0].arrayBuffer()),aac);
 data=aac.slice(0,-1);pick();await get('save').onclick();assert.equal(saves.length,1);
});
