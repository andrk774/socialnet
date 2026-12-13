const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {DOMParser}=require(process.env.STREAM_TEST_DOM||'linkedom');
function setup(responses){
 const elements=new Map();const el=id=>{if(!elements.has(id))elements.set(id,{value:'0',hidden:true,pause(){},load(){},removeAttribute(){},replaceChildren(){},append(){}});return elements.get(id);};
 const blobs=[],requests=[];
 class TestURL extends URL{static createObjectURL(b){blobs.push(b);return 'blob:test';}static revokeObjectURL(){}}
 const context=vm.createContext({DOMParser,URL:TestURL,Blob,Uint8Array,TextDecoder,AbortController,setTimeout,clearTimeout,document:{getElementById:el,createElement:()=>({})},window:{addEventListener(){}},chrome:{runtime:{sendMessage:async()=>({items:[]})}},fetch:async(url,options)=>{requests.push({url,options});const r=responses[url];if(!r)throw Error('Unexpected URL');return r();}});
 for(const file of ['core.js','stream-parser.js','assembler.js'])vm.runInContext(fs.readFileSync(__dirname+'/'+file,'utf8'),context);
 return {context,el,blobs,requests};
}
const base='https://psv4.vkuseraudio.ru/list.mpd';
const aac=Uint8Array.from([255,241,80,128,1,63,252,0,0,255,241,80,128,1,63,252,0,0]);
test('local mislabeled MP3 produces an unchanged AAC copy without network requests',async()=>{
 const s=setup({});await Promise.resolve();
 s.el('local-file').files=[{name:'sample.mp3',size:aac.length,arrayBuffer:async()=>aac.buffer}];
 await s.el('check-file').onclick();
 assert.equal(s.el('save').download,'sample.aac');assert.equal(s.blobs[0].type,'audio/aac');
 assert.deepEqual(new Uint8Array(await s.blobs[0].arrayBuffer()),aac);assert.equal(s.requests.length,0);
 s.el('local-file').files=[{name:'bad.mp3',size:17,arrayBuffer:async()=>aac.slice(0,-1).buffer}];
 await s.el('check-file').onclick();assert.equal(s.el('save').hidden,true);assert.equal(s.blobs.length,1);
});

test('failed build clears the previous download label and preview',async()=>{
 const s=setup({});await Promise.resolve();
 s.el('local-file').files=[{name:'sample.mp3',size:aac.length,arrayBuffer:async()=>aac.buffer}];await s.el('check-file').onclick();
 assert.match(s.el('save').textContent,/Сохранить/);vm.runInContext(`items=[{url:'${base}'}]`,s.context);
 await s.el('build').onclick();assert.equal(s.el('save').hidden,true);assert.equal(s.el('save').textContent,'');assert.equal(s.el('preview').hidden,true);
});
test('HLS AAC split across segment boundaries is checked as a whole',async()=>{
 const root='https://psv4.vkuseraudio.ru/';
 const s=setup({[root+'list.m3u8']:()=>new Response('#EXTM3U\n#EXTINF:1,\na.aac\n#EXTINF:1,\nb.aac\n#EXT-X-ENDLIST'),[root+'a.aac']:()=>new Response(aac.slice(0,11)),[root+'b.aac']:()=>new Response(aac.slice(11))});
 vm.runInContext(`items=[{url:'${root}list.m3u8'}]`,s.context);await s.el('build').onclick();
 assert.equal(s.blobs[0].type,'audio/aac');assert.deepEqual(new Uint8Array(await s.blobs[0].arrayBuffer()),aac);
});
test('DASH SegmentBase selects whole MP4 but rejects WebM audio',()=>{
 const p=setup({}).context.StreamParser;
 const xml=mime=>`<MPD><Period><AdaptationSet contentType="audio" mimeType="${mime}"><Representation><BaseURL>song.mp4</BaseURL><SegmentBase/></Representation></AdaptationSet></Period></MPD>`;
 assert.equal(p.dash(xml('audio/mp4'),base).parts[0].url,'https://psv4.vkuseraudio.ru/song.mp4');
 assert.throws(()=>p.dash(xml('audio/webm'),base));
 assert.throws(()=>p.hls('#EXTM3U\nfirst.m4s\n#EXT-X-MAP:URI="init.mp4"\nlast.m4s\n#EXT-X-ENDLIST',base));
});
test('DASH SegmentList resolves inherited BaseURL and byte ranges',()=>{
 const s=setup({});const p=s.context.StreamParser;
 const result=p.dash('<MPD type="static"><BaseURL>https://psv4.vkuseraudio.ru/a/</BaseURL><Period><AdaptationSet mimeType="audio/mp4"><Representation bandwidth="128000"><SegmentList><Initialization sourceURL="init.mp4" range="0-7"/><SegmentURL media="1.m4s"/><SegmentURL media="2.m4s" mediaRange="8-15"/></SegmentList></Representation></AdaptationSet></Period></MPD>',base);
 assert.equal(result.parts.length,3);assert.equal(result.parts[0].url,'https://psv4.vkuseraudio.ru/a/init.mp4');assert.equal(String(result.parts[2].range),'8,15');
});
test('DASH rejects protected and dynamic presentations',()=>{
 const p=setup({}).context.StreamParser;
 for(const extra of ['type="dynamic"','type="static"'])assert.throws(()=>p.dash(`<MPD ${extra}><Period><AdaptationSet mimeType="audio/mp4"><ContentProtection/><Representation><BaseURL>a.mp4</BaseURL><SegmentBase/></Representation></AdaptationSet></Period></MPD>`,base));
});
test('HLS build preserves init and segment bytes in saved Blob',async()=>{
 const root='https://psv4.vkuseraudio.ru/';
 const s=setup({[root+'list.m3u8']:()=>new Response('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:1,\n1.m4s\n#EXT-X-ENDLIST'),[root+'init.mp4']:()=>new Response(new Uint8Array([0,0,0,8,102,116,121,112])),[root+'1.m4s']:()=>new Response(new Uint8Array([1,2,3]))});
 vm.runInContext(`items=[{url:'${root}list.m3u8'}]`,s.context);
 await s.el('build').onclick();assert.equal(s.blobs.length,1);assert.equal(s.blobs[0].size,11);assert.equal(s.blobs[0].type,'audio/mp4');assert.equal(s.el('save').hidden,false);
 assert(s.requests.every(r=>r.options.credentials==='omit'&&r.options.redirect==='error'));
});
test('truncated response and ignored Range never produce a saved file',async()=>{
 const url='https://psv4.vkuseraudio.ru/a.mp4';
 const s=setup({[url]:()=>new Response(new Uint8Array([1,2]),{headers:{'content-length':'8'}})});
 await assert.rejects(vm.runInContext(`bytes('${url}',null,100,new AbortController().signal)`,s.context),/не полностью/);
 await assert.rejects(vm.runInContext(`bytes('${url}',[0,1],100,new AbortController().signal)`,s.context),/диапазон/);
 assert.equal(s.blobs.length,0);
});
