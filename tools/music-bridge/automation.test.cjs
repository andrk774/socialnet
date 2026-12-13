const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
test('auto collector trusts record URLs, deduplicates and expires',async()=>{
 const state={autoSource:{tabId:1,until:Date.now()+10000,label:''}},listeners=[];
 let raw={id:1,owner_id:2,title:'Song',artist:'Artist',url:'https://vk.ru/mp3/audio_api_unavailable.mp3#x'};
 const ctx=vm.createContext({URL,Date,console,excludeRejected:async x=>x,writes:Promise.resolve(),transfers:new Set(),popup:()=>true,chrome:{
 storage:{session:{get:async()=>state,set:async x=>Object.assign(state,x),remove:async key=>{delete state[key];}}},
 tabs:{get:async()=>({id:1,url:'https://vk.ru/audios1'})},
 scripting:{executeScript:async o=>o.files[0]==='playing.js'?[{result:{raw}}]:[{result:{items:[]}}]},
 alarms:{onAlarm:{addListener:()=>{}}},runtime:{onMessage:{addListener:f=>listeners.push(f)}}}});
 vm.runInContext(fs.readFileSync(__dirname+'/core.js','utf8'),ctx);vm.runInContext('const core=SocialnetVK;',ctx);
 ctx.VKCatalogue=require('./test-runtime.cjs').catalogue(ctx.chrome);
 vm.runInContext(fs.readFileSync(__dirname+'/automation.js','utf8'),ctx);
 await ctx.autoScan();assert.equal(state.catalogue.length,0);
 raw.url='https://psv4.vkuseraudio.ru/a.mp3';await ctx.autoScan();await ctx.autoScan();
 assert.equal(state.catalogue.length,1);assert.equal(state.catalogue[0].key,'2_1');
 state.autoSource.until=0;await ctx.autoScan();assert.equal(state.autoSource,undefined);
});
