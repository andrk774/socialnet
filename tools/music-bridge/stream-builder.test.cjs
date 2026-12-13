const {test}=require('node:test'),assert=require('node:assert/strict');
global.DOMParser=require('linkedom').DOMParser;
require('./core.js');require('./stream-parser.js');require('./stream-builder.js');
const builder=global.StreamBuilder,parser=global.StreamParser,base='https://audio.vkuseraudio.ru/';
const aac=Uint8Array.from([255,241,80,128,1,63,252,0,0,255,241,80,128,1,63,252,0,0]);
function box(type,bytes=[0]){const b=Buffer.alloc(8+bytes.length);b.writeUInt32BE(b.length);b.write(type,4);Buffer.from(bytes).copy(b,8);return b;}
const fields=(size,values)=>{const b=Buffer.alloc(size);for(const [at,n]of values)b.writeUInt32BE(n,at);return b;};
const init=Buffer.concat([box('ftyp'),box('moov',box('trak',Buffer.concat([box('tkhd',fields(16,[[12,1]])),box('mdia',Buffer.concat([box('mdhd',fields(20,[[12,44100]])),box('hdlr',Buffer.concat([Buffer.alloc(8),Buffer.from('soun')]))]))])))]);
const media=Buffer.concat([box('moof',box('traf',Buffer.concat([box('tfhd',fields(8,[[4,1]])),box('tfdt',fields(8,[])),box('trun',fields(16,[[0,768],[4,1],[8,1024],[12,1]]))]))),box('mdat')]);
function fetcher(entries,calls=[]){return async(url,options)=>{calls.push({url,options});assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');const r=entries[url.replace(base,'')];if(!r)throw Error('Unexpected URL');return typeof r==='function'?r(options):new Response(r);};}
test('automatic HLS assembly preserves complete AAC bytes and reports segment progress',async()=>{
 const progress=[],result=await builder.build(base+'list.m3u8',{fetcher:fetcher({'list.m3u8':'#EXTM3U\n#EXTINF:1,\na.aac\n#EXTINF:1,\nb.aac\n#EXT-X-ENDLIST','a.aac':aac.slice(0,11),'b.aac':aac.slice(11)}),onProgress:p=>progress.push(p)});
 assert.equal(result.ext,'aac');assert.deepEqual(result.data,aac);assert.equal(progress.filter(p=>p.stage==='segment').length,2);
});
test('fMP4 streams validate complete boxes and contain init plus media',async()=>{
 const result=await builder.build(base+'list.m3u8',{fetcher:fetcher({'list.m3u8':'#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:1,\na.m4s\n#EXT-X-ENDLIST','init.mp4':init,'a.m4s':media})});
 assert.equal(result.ext,'m4a');assert.deepEqual(Buffer.from(result.data),Buffer.concat([init,media]));
 for(const b of [init,media,Buffer.concat([init,media]).subarray(0,-1)])assert.throws(()=>builder.mp4(b));
});
test('DASH timeline and numbered duration templates remain bounded and preserve ordering',()=>{
 const document=body=>`<MPD type="static" mediaPresentationDuration="PT3S"><Period><AdaptationSet mimeType="audio/mp4"><SegmentTemplate timescale="10" initialization="init-$RepresentationID$.mp4" ${body}/><Representation id="a" bandwidth="64000"/></AdaptationSet></Period></MPD>`;
 const fixed=parser.dash(document('duration="10" startNumber="5" media="seg-$Number%03d$.m4s"'),base+'list.mpd');
 assert.equal(fixed.parts[0].url,base+'init-a.mp4');assert.equal(fixed.parts[3].url,base+'seg-007.m4s');
 const timeline=parser.dash(document('media="seg-$Time$.m4s"><SegmentTimeline><S t="0" d="10" r="-1"/></SegmentTimeline></SegmentTemplate><SegmentTemplate'),base+'list.mpd');
 assert.equal(timeline.parts[3].url,base+'seg-20.m4s');
});
test('DASH automatic build works with SegmentList and actual segment bytes',async()=>{
 const xml='<MPD><Period><AdaptationSet mimeType="audio/mp4"><Representation><SegmentList><Initialization sourceURL="init.mp4"/><SegmentURL media="a.m4s"/></SegmentList></Representation></AdaptationSet></Period></MPD>';
 const r=await builder.build(base+'list.mpd',{fetcher:fetcher({'list.mpd':xml,'init.mp4':init,'a.m4s':media})});assert.equal(r.mime,'audio/mp4');assert.equal(r.data.length,init.length+media.length);
});
test('transient segment errors retry twice and successful segments are not fetched again',async()=>{
 let tries=0;const calls=[];
 const r=await builder.build(base+'list.m3u8',{delay:async()=>{},fetcher:fetcher({'list.m3u8':'#EXTM3U\n#EXTINF:1,\na.aac\n#EXT-X-ENDLIST','a.aac':()=>++tries<3?new Response('',{status:503}):new Response(aac)},calls)});
 assert.equal(tries,3);assert.equal(r.ext,'aac');assert.equal(calls.filter(c=>c.url.endsWith('.m3u8')).length,1);
});
test('access denial is not retried and does not yield assembled data',async()=>{
 let calls=0;await assert.rejects(builder.bytes(base+'a.aac',null,100,{delay:async()=>{},fetcher:async()=>{calls++;return new Response('',{status:403});}}),/HTTP 403/);assert.equal(calls,1);
});
test('truncation, ignored Range, empty and oversized segments fail before upload',async()=>{
 for(const [range,response,cap] of [[null,new Response(aac,{headers:{'content-length':'100'}}),100],[ [0,1],new Response(aac),100],[null,new Response(''),100],[null,new Response(aac),2]])
  await assert.rejects(builder.bytes(base+'a.aac',range,cap,{fetcher:async()=>response}));
});
test('cancellation prevents the next segment and any completed result',async()=>{
 const c=new AbortController(),calls=[];await assert.rejects(builder.build(base+'list.m3u8',{signal:c.signal,fetcher:fetcher({'list.m3u8':'#EXTM3U\na.aac\nb.aac\n#EXT-X-ENDLIST','a.aac':()=>{c.abort();return new Response(aac);}},calls)}),/отменена/);
 assert(!calls.some(x=>x.url.endsWith('b.aac')));
});
test('DRM, live streams, unrelated hosts and unbounded DASH are explicit errors',()=>{
 assert.throws(()=>parser.hls('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128\na.aac\n#EXT-X-ENDLIST',base),/Зашифрованный/);
 assert.throws(()=>parser.hls('#EXTM3U\na.aac',base),/эфир/);
 assert.throws(()=>parser.hls('#EXTM3U\nhttps://evil.test/a.aac\n#EXT-X-ENDLIST',base),/сервер/);
 assert.throws(()=>parser.dash('<MPD><Period><AdaptationSet mimeType="audio/mp4"><Representation><SegmentTemplate media="a-$Time$.m4s" initialization="init.mp4"><SegmentTimeline><S d="10" r="-1"/></SegmentTimeline></SegmentTemplate></Representation></AdaptationSet></Period></MPD>',base),/Неограниченный/);
});
test('a known duration mismatch is not silently saved as the requested track',async()=>{
 await assert.rejects(builder.build(base+'list.m3u8',{expectedDuration:120,fetcher:fetcher({'list.m3u8':'#EXTM3U\na.aac\n#EXT-X-ENDLIST','a.aac':aac})}),/Длительность/);
});
test('catalogue preserves a manifest for the exact ID without treating it as an MP3',()=>{
 const c=SocialnetVK,t=c.track([1,2,base+'list.m3u8','Song','Artist']);assert.equal(t.url,null);assert.equal(t.stream,base+'list.m3u8');
 const list=c.merge([{...t,url:base+'stale.mp3',stream:null}],[t]);assert.equal(list[0].url,null);assert.equal(list[0].stream,t.stream);
});
test('MP4 repeated fragments and duration mismatch cannot become completed tracks',async()=>{
 assert.throws(()=>builder.mp4(Buffer.concat([init,media,media])),/Пропуск или повтор/);
 await assert.rejects(builder.build(base+'list.m3u8',{expectedDuration:2,fetcher:fetcher({'list.m3u8':'#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:2,\na.m4s\n#EXT-X-ENDLIST','init.mp4':init,'a.m4s':media})}),/Длительность/);
});
