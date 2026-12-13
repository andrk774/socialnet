const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function setup(){
 class XHR{open(){}addEventListener(n,f){this.listener=f;}getResponseHeader(){return 'application/json';}}
 class Media{constructor(){this.tagName='AUDIO';this.events={};this.currentSrc='old';}addEventListener(n,f){this.events[n]=f;}play(){return 42;}load(){}}
 const ctx=vm.createContext({URL,location:{href:'https://vk.ru/'},XMLHttpRequest:XHR,HTMLMediaElement:Media,document:{querySelectorAll:()=>[]},Date});ctx.window=ctx;
 vm.runInContext(fs.readFileSync(__dirname+'/observe.js','utf8'),ctx);
 return {state:vm.runInContext("window[Symbol.for('socialnet.provenance.v1')]",ctx),XHR,Media};
}
test('only explicit ID and URL in same record are linked',()=>{const s=setup(),x=new s.XHR();x.open('GET','/al_audio.php');x.status=200;x.responseURL='https://vk.ru/al_audio.php';x.responseType='json';x.response={items:[[12,34,'https://psv4.vkuseraudio.ru/a.mp3','Song','Artist',123]],other:{id:90,owner_id:34,title:'Other',artist:'A'},url:'https://psv4.vkuseraudio.ru/b.mp3'};x.listener();assert.equal(s.state.records.get('34_12').duration,123);assert.equal(s.state.records.has('34_90'),false);});
test('masked URLs and redirected non-audio endpoints are not linked',()=>{const s=setup(),x=new s.XHR();x.open('GET','/al_audio.php');x.status=200;x.responseType='json';x.response=[12,34,'https://vk.ru/mp3/audio_api_unavailable.mp3','S','A'];x.responseURL='https://vk.ru/al_audio.php';x.listener();assert.equal(s.state.records.size,0);x.response=[12,34,'https://psv4.vkuseraudio.ru/a.mp3','S','A'];x.responseURL='https://other.test/';x.listener();assert.equal(s.state.records.size,0);});
test('detached audio retains play behavior and media events',()=>{const s=setup(),a=new s.Media();assert.equal(a.play(),42);a.currentSrc='new';a.events.loadedmetadata();assert.equal(s.state.media.get(a).src,'new');a.events.emptied();assert.equal(s.state.media.get(a).event,'emptied');});
test('text JSON envelopes preserve explicit object identity, not sibling URL',()=>{
 const s=setup(),x=new s.XHR();x.open('POST','/al_audio.php');x.status=200;x.responseURL='https://vk.ru/al_audio.php';x.responseType='text';x.getResponseHeader=()=> 'text/html; charset=utf-8';
 x.responseText='<!--'+JSON.stringify({payload:[0,JSON.stringify({items:[{id:21,owner_id:-7,title:'Song',artist:'Artist',duration:245,url:'https://psv4.vkuseraudio.ru/a.mp3'},{id:22,owner_id:-7,title:'Next',artist:'Artist'}],url:'https://psv4.vkuseraudio.ru/b.mp3'})]});
 x.listener();assert.equal(s.state.records.get('-7_21').duration,245);assert.equal(s.state.records.has('-7_22'),false);
});
test('response scripts and oversized envelopes are never evaluated',()=>{
 const s=setup(),x=new s.XHR();x.open('GET','/al_audio.php');x.status=200;x.responseURL='https://vk.ru/al_audio.php';x.responseType='text';x.getResponseHeader=()=> 'text/plain';
 x.responseText='globalThis.pwned=true; [1,2,"https://psv4.vkuseraudio.ru/a.mp3","T","A"]';x.listener();assert.equal(s.state.records.size,0);
 x.responseText=JSON.stringify({padding:'x'.repeat(2*1024*1024),item:[1,2,'https://psv4.vkuseraudio.ru/a.mp3','T','A']});x.listener();assert.equal(s.state.records.size,0);
});
