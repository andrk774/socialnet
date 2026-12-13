const {test}=require('node:test'),assert=require('node:assert/strict');
require('./core.js');
const core=global.SocialnetVK;
const frame=()=>Uint8Array.from([255,241,80,128,1,63,252,0,0]);
const aac=()=>Uint8Array.from([...frame(),...frame()]);
test('ADTS bytes identify AAC-LC and exact duration regardless of filename',()=>{
 const info=core.audioFormat(aac(),true);
 assert.equal(info.ext,'aac');assert.equal(info.mime,'audio/aac');assert.equal(info.codec,'AAC-LC');
 assert.equal(info.channels,2);assert.equal(info.sampleRate,44100);assert.equal(info.duration,2048/44100);
 assert.equal(core.audioFormat(aac()).ext,'aac');
});
test('complete AAC validation rejects truncated frames, corrupt tails and parameter changes',()=>{
 assert.throws(()=>core.audioFormat(aac().slice(0,-1),true));
 assert.throws(()=>core.audioFormat(Uint8Array.from([...aac(),0]),true));
 const changed=aac();changed[11]=76;assert.throws(()=>core.audioFormat(changed,true));
 assert.throws(()=>core.audioFormat(frame()));
});
test('ID3 prefix does not turn AAC into MP3',()=>{
 const data=Uint8Array.from([73,68,51,4,0,0,0,0,0,0,...aac()]);
 assert.equal(core.audioFormat(data,true).ext,'aac');
 assert.throws(()=>core.audioFormat(new TextEncoder().encode('ID3 metadata only, no audio')));
});
test('MP3 requires two MPEG Layer III frame headers at correct offsets',()=>{
 const b=new Uint8Array(834);b.set([255,251,144,0]);b.set([255,251,144,0],417);
 assert.equal(core.audioFormat(b).ext,'mp3');b[417]=0;assert.throws(()=>core.audioFormat(b));
 assert.throws(()=>core.audioFormat(new TextEncoder().encode('<html>not an audio file</html>')));
});
test('prefix probe overrides misleading MIME and rejects wrong Range start',async()=>{
 let options;
 const info=await core.probeAudio('https://psv4.vkuseraudio.ru/a.mp3',async(u,o)=>{options=o;return new Response(aac(),{headers:{'content-type':'audio/mpeg'}});});
 assert.equal(info.ext,'aac');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
 assert.equal(options.headers.Range,'bytes=0-262143');
 await assert.rejects(core.probeAudio('https://psv4.vkuseraudio.ru/a.mp3',async()=>new Response(aac(),{status:206,headers:{'content-range':'bytes 9-26/27'}})));
});
