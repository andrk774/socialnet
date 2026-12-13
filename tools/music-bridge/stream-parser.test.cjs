const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({URL});vm.runInContext(fs.readFileSync(__dirname+'/stream-parser.js','utf8'),context);const p=context.StreamParser;
const base='https://vd1.okcdn.ru/path/list.m3u8';
test('HLS fMP4 preserves initialization, order and relative URLs',()=>{
  const r=p.hls('#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:5,\na.m4s\n#EXTINF:5,\nb.m4s\n#EXT-X-ENDLIST',base);
  assert.equal(r.format,'m4a');assert.equal(r.parts.length,3);assert.equal(r.parts[2].url,'https://vd1.okcdn.ru/path/b.m4s');
});
test('HLS ranges require valid offsets and follow same-resource implicit offsets',()=>{
  const r=p.hls('#EXTM3U\n#EXT-X-BYTERANGE:10@0\na.aac\n#EXT-X-BYTERANGE:20\na.aac\n#EXT-X-ENDLIST',base);
  assert.equal(String(r.parts[1].range),'10,29');
  assert.throws(()=>p.hls('#EXTM3U\n#EXT-X-BYTERANGE:20\na.aac\n#EXT-X-ENDLIST',base));
  assert.throws(()=>p.range('nonsense'));
});
test('HLS master selects separate audio, rejects encrypted/live/discontinuous streams',()=>{
  assert.equal(p.hls('#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,URI="audio.m3u8",DEFAULT=YES',base).child,'https://vd1.okcdn.ru/path/audio.m3u8');
  for(const txt of ['#EXTM3U\na.ts','#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\na.ts\n#EXT-X-ENDLIST','#EXTM3U\na.ts\n#EXT-X-DISCONTINUITY\nb.ts\n#EXT-X-ENDLIST'])assert.throws(()=>p.hls(txt,base));
});
test('manifest URLs reject unrelated hosts, credentials and protocols',()=>{
  for(const u of ['http://vd1.okcdn.ru/x','https://okcdn.ru.evil.test/x','https://name@vd1.okcdn.ru/x','file:///x'])assert.throws(()=>p.url(u));
  assert.equal(p.url('../audio',base),'https://vd1.okcdn.ru/audio');
});
