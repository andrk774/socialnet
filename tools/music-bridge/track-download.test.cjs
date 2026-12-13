const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('./core.js');
function setup(player={},row={}){let current=1,downloads=[],state='in_progress',exists=true,data={autoSource:{tabId:7,until:Date.now()+60000},catalogue:[{key:'2_1',cover:'https://sun.vkuserphoto.ru/a.jpg',...row}]};
 const chrome={runtime:{id:'test',onMessage:{addListener(){}}},storage:{session:{get:async()=>data,set:async o=>Object.assign(data,o),remove:async k=>delete data[k]}},scripting:{executeScript:async()=>[{result:{raw:{id:current,owner_id:2,title:'Song',artist:'Artist',url:'https://psv4.vkuseraudio.ru/a.mp3'},...player}}]},downloads:{download:async o=>{downloads.push(o);return downloads.length;},search:async()=>[{state,exists}],cancel:async()=>{}}};
 const tabs=[];chrome.runtime.getURL=p=>'chrome-extension://test/'+p;chrome.tabs={create:async o=>{const tab={id:99,...o};tabs.push(tab);return tab;},get:async()=>tabs[0]};
 const aac=Uint8Array.from([255,241,80,128,1,63,252,0,0,255,241,80,128,1,63,252,0,0]);
 const ctx=vm.createContext({excludeRejected:async items=>items,AudioDownloadHistory:{check:async()=>null,start:async(key,o)=>({id:await chrome.downloads.download(o)})},chrome,core:global.SocialnetVK,Date,URL,AbortSignal,fetch:async (url,options)=>options?.method==='HEAD'?({ok:true,headers:{get:n=>n==='content-type'?(url.endsWith('.jpg')?'image/jpeg':'audio/mpeg'):'1000'}}):new Response(aac,{headers:{'content-type':'audio/mpeg'}})});
 vm.runInContext(fs.readFileSync(__dirname+'/track-download.js','utf8'),ctx);
 return {downloads,tabs,data,history:ctx.AudioDownloadHistory,set current(v){current=v;},set state(v){state=v;},set exists(v){exists=v;},run:()=>ctx.trackDownload({op:'trackPoll',key:'2_1'},{id:'test',frameId:0,url:'https://vk.ru/audios2',tab:{id:7}})};}
test('mismatched player never downloads',async()=>{const s=setup();s.current=3;assert.equal((await s.run()).state,'waiting');assert.equal(s.downloads.length,0);});
test('downloads audio and cover once and waits for browser completion',async()=>{const s=setup();assert.equal((await s.run()).state,'downloading');assert.equal(s.downloads.length,2);assert.equal((await s.run()).state,'downloading');assert.equal(s.downloads.length,2);s.state='complete';assert.equal((await s.run()).state,'complete');});
test('interruption is reported',async()=>{const s=setup();await s.run();s.state='interrupted';assert.ok((await s.run()).error);});
test('AAC served as MP3 is saved with its actual extension',async()=>{const s=setup();assert.equal((await s.run()).state,'downloading');assert.match(s.downloads[0].filename,/\.aac$/);});
test('an existing unfinished download is not reported as downloaded',async()=>{const s=setup();s.history.check=async()=> 'downloading';assert.equal((await s.run()).state,'downloading');assert.equal(s.downloads.length,0);s.history.check=async()=> 'complete';assert.equal((await s.run()).state,'complete');});
test('a concurrent start waits for the existing download instead of claiming completion',async()=>{const s=setup();s.history.start=async()=>({skipped:true,state:'downloading'});assert.equal((await s.run()).state,'downloading');assert.equal(s.downloads.length,0);});
test('download uses the larger matching player cover instead of the catalogue thumbnail',async()=>{const s=setup({title:'Song',artist:'Artist',cover:'https://sun.vkuserphoto.ru/large.jpg',cover_width:1200,cover_height:1200},{cover_width:68,cover_height:68});await s.run();assert.equal(s.downloads[1].url,'https://sun.vkuserphoto.ru/large.jpg');});
test('larger player cover is rejected when its song does not match',async()=>{const s=setup({title:'Other',artist:'Artist',cover:'https://sun.vkuserphoto.ru/wrong.jpg',cover_width:1200,cover_height:1200},{cover_width:68,cover_height:68});await s.run();assert.equal(s.downloads[1].url,'https://sun.vkuserphoto.ru/a.jpg');});
test('player-bound HLS opens one automatic queue and waits for completed browser download',async()=>{
 const stream='https://psv4.vkuseraudio.ru/list.m3u8',s=setup({raw:{id:1,owner_id:2,title:'Song',artist:'Artist',url:stream}});
 assert.equal((await s.run()).state,'downloading');assert.equal(s.tabs.length,1);assert.equal(s.data.catalogue[0].stream,stream);assert.equal(s.downloads.length,0);
 assert.equal((await s.run()).state,'downloading');assert.equal(s.tabs.length,1);s.history.check=async()=> 'complete';assert.equal((await s.run()).state,'complete');
});
test('automatic stream queue errors are reported to the advancing source queue',async()=>{
 const s=setup({raw:{id:1,owner_id:2,title:'Song',artist:'Artist',url:'https://psv4.vkuseraudio.ru/list.mpd'}});await s.run();
 s.data['downloadResult:audio:2_1']={state:'error',time:Date.now()+1,message:'Incomplete segment'};assert.equal((await s.run()).error,'Incomplete segment');
});

test('a deleted file in the player download slot is not reported complete',async()=>{const s=setup();await s.run();s.state='complete';s.exists=false;assert.match((await s.run()).error,/заново/);});
