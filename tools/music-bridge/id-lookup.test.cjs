const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {parseHTML}=require('linkedom');
require('./core.js');require('./id-lookup.js');
const lookup=global.VKTrackLookup,key='-123_456',url='https://test.vkuseraudio.ru/song.wav';
const row=(extra={})=>({id:456,owner_id:-123,title:'Song',artist:'Artist',url,duration:120,...extra});
const response=(data)=>new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}});

test('ID lookup accepts complete IDs and canonical source links',()=>{
 for(const input of [key,`audio${key}`,`https://vk.ru/audio${key}`,`https://www.vk.com/audio${key}?from=music`])assert.equal(lookup.identity(input),key);
 assert.equal(lookup.identity('123_456'),'123_456');
 assert.equal(lookup.identity('9007199254740993_456'),'9007199254740993_456');
});
test('ID lookup rejects incomplete, malformed and foreign inputs',()=>{
 for(const input of ['456','0_1','1_0','1_-2','01_2','1_2,3_4','1_2/../3','https://vk.ru.evil.test/audio1_2','https://x:y@vk.ru/audio1_2','https://vk.ru:443/audio1_2/../other','http://vk.ru/audio1_2','1_2<script>',null,'1'.repeat(2500)])assert.throws(()=>lookup.identity(input));
});
test('exact API identity and largest supplied cover are preserved',()=>{
 const a=row({album:{thumb:{photo_34:'https://x.userapi.com/small.jpg',photo_1200:'https://x.userapi.com/large.jpg',photo_5000:'https://evil.test/cover.jpg'}}});
 const result=lookup.apiResult({response:[a]},key);
 assert.equal(result.track.key,key);assert.equal(result.track.url,url);assert.equal(result.track.cover,'https://x.userapi.com/large.jpg');assert.equal(result.track.cover_width,1200);
});
test('wrong, ambiguous, unsafe numeric identities and no matching row are rejected',()=>{
 assert.throws(()=>lookup.apiResult({response:[row({id:4})]},key),/ID/);
 assert.throws(()=>lookup.apiResult({response:[row(),row()]},key),/неоднознач/);
 assert.throws(()=>lookup.apiResult({response:[]},key),/недоступен/);
 assert.throws(()=>lookup.record(row({id:9007199254740993}),'\u002d123_9007199254740992'),/некорректный ID/);
});
test('a URL is never joined to an ID from a different record',()=>{
 const result=lookup.apiResult({response:[row({url:''}),row({id:999,url})]},key);
 assert.equal(result.track.url,null);assert.equal(result.stream,null);
});
test('HLS and DASH are kept separate from importable files',()=>{
 for(const ext of ['m3u8','mpd']){const result=lookup.record(row({url:`https://x.vkuseraudio.ru/a.${ext}?sig=test`}),key);assert.equal(result.track.url,null);assert.match(result.stream,new RegExp(ext));}
 for(const u of ['https://evil.test/a.m3u8','https://x.vkuseraudio.ru.evil.test/a.m3u8','http://x.vkuseraudio.ru/a.m3u8','https://u:p@x.vkuseraudio.ru/a.m3u8','https://x.vkuseraudio.ru:8443/a.m3u8','https://x.vkuseraudio.ru/a.m3u8#fragment','javascript:alert(1)'])assert.equal(lookup.streamURL(u),null);
});
test('API errors omit server text, token echoes and request parameters',()=>{
 for(const code of [5,6,7,14,15,20,100,999]){
  let message='';try{lookup.apiResult({error:{error_code:code,error_msg:'secret-sentinel',request_params:[{key:'access_token',value:'secret-sentinel'}]}},key);}catch(e){message=e.message;}
  assert(message);assert(!message.includes('secret-sentinel'));assert(!message.includes('access_token'));
 }
});
test('API request sends token in POST only to fixed source endpoint, omits cookies and redirects',async()=>{
 let calls=0;const result=await lookup.request(key,'fixture-token-123',{fetcher:async(endpoint,options)=>{
  calls++;assert.equal(endpoint,'https://api.vk.com/method/audio.getById');assert.equal(options.method,'POST');
  assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
  assert.equal(options.body.get('audios'),key);assert.equal(options.body.get('v'),'5.199');assert.equal(options.body.get('access_token'),'fixture-token-123');
  return response({response:[row()]});
 }});assert.equal(calls,1);assert.equal(result.track.key,key);assert(!JSON.stringify(result).includes('fixture-token'));
});
test('invalid input and cancelled request never reach the API',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;const fetcher=async()=>{calls++;return response({response:[]});};
 await assert.rejects(lookup.request('456','fixture-token-123',{fetcher}),/полный ID/);
 await assert.rejects(lookup.request(key,'https://vk.ru/token',{fetcher}),/токен/);
 await assert.rejects(lookup.request(key,'fixture-token-123',{fetcher,signal:controller.signal}),/отменён/);
 assert.equal(calls,0);
});
test('in-flight cancellation is reported without the request contents',async()=>{
 const controller=new AbortController();const pending=lookup.request(key,'fixture-token-123',{signal:controller.signal,fetcher:async(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(new DOMException('abort','AbortError'))))});
 controller.abort();await assert.rejects(pending,/отменён/);
});
test('HTTP, unreadable and oversized API responses fail clearly',async()=>{
 await assert.rejects(lookup.request(key,'fixture-token-123',{fetcher:async()=>new Response('secret-token',{status:403})}),/HTTP 403/);
 await assert.rejects(lookup.request(key,'fixture-token-123',{fetcher:async()=>new Response('<html>secret</html>')}),/прочитать/);
 await assert.rejects(lookup.request(key,'fixture-token-123',{fetcher:async()=>new Response('x'.repeat(1024*1024+1))}),/слишком большой/);
 await assert.rejects(lookup.request(key,'fixture-token-123',{fetcher:async()=>{throw new TypeError('secret-token');}}),/связаться/);
});
function page(html,current,linked){
 const {window,document}=parseHTML(`<html><body>${html}</body></html>`);
 window.getAudioPlayer=()=>({getCurrentAudio:()=>current});
 if(linked)window[Symbol.for('socialnet.provenance.v1')]={records:new Map([[key,linked]])};
 return vm.runInNewContext(`(${lookup.pageRecord.toString()})(${JSON.stringify(key)})`,{window,document,location:{href:'https://vk.ru/music'},URL,Symbol,Date});
}
test('page lookup selects the requested row instead of the currently playing neighbor',()=>{
 const raw=[456,-123,url,'Exact song','Artist',120];const html=`<div data-audio='${JSON.stringify(raw)}'></div>`;
 const result=page(html,row({id:7,title:'Neighbor'}));assert.equal(result.id,'456');assert.equal(result.title,'Exact song');assert.equal(result.url,url);
});
test('page lookup supports modern semantic IDs and exact recent response provenance',()=>{
 const html=`<div data-audio-id="${key}" data-testentitytag="audio"><a href="/audio${key}">Exact song</a><a href="/artist/test">Artist</a></div>`;
 const result=page(html,null,{url,time:Date.now()});assert.equal(result.url,url);assert.equal(result.artist,'Artist');
 const expired=page(html,null,{url,time:Date.now()-130000});assert(!expired.url);
});
test('page lookup never treats global media metadata or a neighbor URL as an exact match',()=>{
 assert.equal(page('',row({id:7})),null);
 assert.equal(page(`<audio src="${url}"></audio>`,null),null);
});
function background(){
 let listener;const data={};
 const chrome={runtime:{id:'test',getURL:p=>'chrome-extension://test/'+p,onMessage:{addListener:f=>listener=f},onConnect:{addListener:()=>{}}},
  storage:{session:{get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(k=>[k,data[k]])),set:async value=>Object.assign(data,value)}}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/background.js','utf8'),{crypto:require('node:crypto').webcrypto,TextEncoder,chrome,VKCatalogue:require('./test-runtime.cjs').catalogue(chrome),SocialnetVK,VKTrackLookup:lookup,importScripts(){},URL,AbortController,setTimeout,clearTimeout});
 const call=(message,path='lookup.html',id='test')=>new Promise(resolve=>listener(message,{id,frameId:0,tab:{id:7},url:path.includes('://')?path:chrome.runtime.getURL(path)},resolve));
 return {data,call};
}
test('lookup page can add an exact track but ordinary pages cannot',async()=>{
 const s=background(),track=lookup.record(row(),key).track;
 assert((await s.call({op:'collect',items:[track]},'https://vk.ru/music')).error);assert(!s.data.catalogue);
 assert((await s.call({op:'collect',items:[track]})).itemAvailable);assert.equal(s.data.catalogue.length,1);
 await s.call({op:'collect',items:[track]});assert.equal(s.data.catalogue.length,1);
 assert((await s.call({op:'clear'})).error);
});
test('lookup cannot re-add a file rejected for this ID',async()=>{
 const s=background();s.data.rejectedAudio={[key]:[url]};
 const result=await s.call({op:'collect',items:[lookup.record(row(),key).track]});assert.equal(result.itemAvailable,false);assert.equal(s.data.catalogue[0].url,null);
});
test('HLS handoff is restricted to extension lookup, expires and excludes extra fields',async()=>{
 const s=background(),message={op:'lookupStream',key,url:'https://x.vkuseraudio.ru/a.m3u8',title:'Song',access_token:'secret-sentinel'};
 assert((await s.call(message,'https://vk.ru/music')).error);
 assert((await s.call({...message,url:'https://evil.test/a.m3u8'})).error);
 assert.deepEqual(Object.keys(await s.call(message)),[]);assert(!JSON.stringify(s.data).includes('secret-sentinel'));
 assert.equal((await s.call({op:'streamManifests'},'assembler.html')).items.length,1);
 s.data.idLookupStream.until=Date.now()-1;assert.equal((await s.call({op:'streamManifests'},'assembler.html')).items.length,0);
});
test('stream catalogue exposes availability to the permitted tab, never the manifest URL',async()=>{
 const s=background(),stream='https://x.vkuseraudio.ru/list.mpd';
 assert((await s.call({op:'collect',items:[lookup.record(row({url:stream}),key).track]})).itemAvailable);
 assert((await s.call({op:'catalogue'},'https://social.test/music')).error);
 s.data.allowed={tabId:7,origin:'https://social.test',until:Date.now()+10000};
 const result=await s.call({op:'catalogue'},'https://social.test/music');assert.equal(result.items[0].available,true);assert.equal(result.items[0].is_stream,true);assert(!JSON.stringify(result).includes(stream));
});
