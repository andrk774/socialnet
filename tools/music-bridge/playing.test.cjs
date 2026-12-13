const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
require('./core.js');
const script=fs.readFileSync(__dirname+'/playing.js','utf8');

function detachedFixture(){
 class Media { constructor(){this.tagName='AUDIO';this.paused=false;this.ended=false;this.readyState=4;this.currentSrc='https://psv7.vkuseraudio.ru/current.mp3';} play(){return Promise.resolve();} }
 const raw=[1,2,'https://vk.ru/mp3/audio_api_unavailable.mp3','Title','Artist'];
 const player={getCurrentAudio:()=>raw};
 const context=vm.createContext({HTMLMediaElement:Media,window:{getAudioPlayer:()=>player},navigator:{mediaSession:{metadata:{title:'Title',artist:'Artist'}}},document:{querySelectorAll:()=>[]}});
 return {Media,player,context,run:()=>vm.runInContext(script,context)};
}

test('attempt baseline rejects previous source before its first association',()=>{
 const f=detachedFixture(),a=new f.Media();f.player.audio=a;
 f.context.window[Symbol.for('socialnet.provenance.v1')]={records:new Map(),expected:{key:'2_1',prior:'2_9',sources:new Set([a.currentSrc])}};
 assert.equal(f.run().url,null);assert.match(f.run().reason,/предыдущей/);
 a.currentSrc='https://psv7.vkuseraudio.ru/new.mp3';assert.equal(f.run().url,a.currentSrc);
});

test('blob needs exact provenance and wrong duration is rejected',()=>{
 const f=detachedFixture(),a=new f.Media();f.player.audio=a;a.currentSrc='blob:test';
 f.context.window[Symbol.for('socialnet.provenance.v1')]={records:new Map(),blobs:new Map()};
 assert.equal(f.run().url,null);
 f.context.window[Symbol.for('socialnet.provenance.v1')].blobs.set('blob:test','https://psv7.vkuseraudio.ru/new.mp3');
 assert.equal(f.run().source,'response-blob');
 a.duration=200;f.player.getCurrentAudio=()=>[1,2,'unresolved','Title','Artist',100];
 assert.equal(f.run().url,null);assert.match(f.run().reason,/Длительность/);
});

test('response explicit ID does not attach to another track',()=>{
 const f=detachedFixture();
 const records=new Map([['2_9',{url:'https://psv7.vkuseraudio.ru/other.mp3',time:Date.now()}]]);
 f.context.window[Symbol.for('socialnet.provenance.v1')]={records};assert.equal(f.run().url,null);
 records.set('2_1',{url:'https://psv7.vkuseraudio.ru/correct.mp3',time:Date.now()});assert.equal(f.run().source,'response-id');
});

test('does not relabel the previous audio source when current record advances',()=>{
 const f=detachedFixture(),audio=new f.Media();f.player.audio=audio;
 assert.equal(f.run().url,audio.currentSrc);
 f.player.getCurrentAudio=()=>[3,2,'unresolved','Next','Artist'];
 f.context.navigator.mediaSession.metadata.title='Next';
 const stale=f.run();assert.equal(stale.url,null);assert(stale.reason);
 audio.currentSrc='https://psv7.vkuseraudio.ru/next.mp3';
 assert.equal(f.run().url,audio.currentSrc);
 f.player.getCurrentAudio=()=>[1,2,'unresolved','Title','Artist'];
 f.context.navigator.mediaSession.metadata.title='Title';
 audio.currentSrc='https://psv7.vkuseraudio.ru/current.mp3';
 assert.equal(f.run().url,audio.currentSrc);
});

test('equivalent encoded metadata matches without ignoring different artists',()=>{
 const f=detachedFixture();f.player.audio=new f.Media();
 f.player.getCurrentAudio=()=>[1,2,'unresolved','A &quot;mix&quot;','Brother&#x160;'];
 f.context.navigator.mediaSession.metadata={title:'A "mix"',artist:'BrotherŠ'};
 assert(f.run().url);
 f.context.navigator.mediaSession.metadata.artist='Other';assert.equal(f.run().url,null);
});
test('finds already playing detached audio owned by player without invoking getters',()=>{
 const f=detachedFixture();f.player.engine={media:new f.Media()};
 Object.defineProperty(f.player,'danger',{get(){throw Error('must not be invoked');}});
 assert.equal(f.run().url,'https://psv7.vkuseraudio.ru/current.mp3');
});
test('observes detached play before polling, installs only once and rejects stale labels',async()=>{
 const f=detachedFixture();f.run();const wrapped=f.Media.prototype.play;
 const media=new f.Media();await media.play();
 assert.equal(f.run().url,media.currentSrc);assert.equal(f.Media.prototype.play,wrapped);
 f.context.navigator.mediaSession.metadata.title='Other';assert.equal(f.run().url,null);
});
test('rejects paused, DRM and ambiguous detached sources',()=>{
 const f=detachedFixture(),a=new f.Media();f.player.audio=a;
 a.paused=true;assert.equal(f.run().url,null);
 a.paused=false;a.mediaKeys={};assert.equal(f.run().url,null);
 a.mediaKeys=null;f.player.preload=new f.Media();assert.equal(f.run().url,null);
});

test('page snapshot survives serialization of a decorated 32-field source record',()=>{
 const raw=[123,-200123,'https://psv4.vkuseraudio.ru/track.mp3','Song','Artist'];
 raw.length=32;raw[20]={};raw[20].cycle=raw;
 raw.toJSON=()=>null;
 const snapshot=vm.runInNewContext(script,{window:{getAudioPlayer:()=>({getCurrentAudio:()=>raw})},navigator:{mediaSession:{metadata:{title:'Song',artist:'Artist'}}},document:{querySelectorAll:()=>[]}});
 const transferred=JSON.parse(JSON.stringify(snapshot));
 const track=SocialnetVK.playingTrack(transferred,[]);
 assert.equal(track.key,'-200123_123');assert.equal(track.title,'Song');assert.equal(track.url,raw[2]);
 assert.deepEqual(Object.keys(transferred.raw).sort(),['artist','duration','id','owner_id','title','url']);
});

test('missing raw labels resolve by stable ID rather than title',()=>{
 const url='https://psv4.vkuseraudio.ru/current.mp3';
 const items=[SocialnetVK.track({id:1,owner_id:2,title:'T',artist:'A'}),SocialnetVK.track({id:3,owner_id:2,title:'T',artist:'A'})];
 const found=SocialnetVK.playingTrack({raw:[1,2,url,null,null]},items);
 assert.equal(found.key,'2_1');assert.equal(found.url,url);assert.equal(found.title,'T');
 assert.equal(SocialnetVK.playingTrack({raw:[4,2,url,null,null],title:'T',artist:'A'},items).key,'2_4');
});

test('valid player identity can use media-session labels without a visible row',()=>{
 const result=SocialnetVK.playingTrack({raw:[4,2,'https://psv4.vkuseraudio.ru/current.mp3',null,null],title:'Now',artist:'Artist'},[]);
 assert.equal(result.key,'2_4');assert.equal(result.title,'Now');
});

test('playing source updates exact identity without losing playlists',()=>{
 const old=SocialnetVK.track({id:1,owner_id:2,title:'T',artist:'A'});
 old.playlists=['Mix'];
 const source='https://psv4.vkuseraudio.ru/a.mp3';
 const current=SocialnetVK.playingTrack({title:'T',artist:'A',url:source},[old]);
 const merged=SocialnetVK.merge([old],[current]);
 assert.equal(merged[0].url,source);
 assert.deepEqual(merged[0].playlists,['Mix']);
 assert.throws(()=>SocialnetVK.playingTrack({title:'T',artist:'A',url:source},[old,{...old,key:'2_3'}]));
});

test('unsupported playback sources explain HLS and blob separately',()=>{
 const raw=[1,2,'','T','A'];
 assert.throws(()=>SocialnetVK.playingTrack({raw,url:'blob:https://vk.ru/id'},[]),/blob:/);
 assert.throws(()=>SocialnetVK.playingTrack({raw,url:'https://psv4.vkuseraudio.ru/a.m3u8'},[]),/HLS/);
});
test('ru host is exact and HTTPS only',()=>{
 assert(SocialnetVK.audioURL('https://psv4.vkuseraudio.ru/s/test.mp3?siren=1'));
 for(const url of ['https://vkuseraudio.ru.evil.test/a.mp3','http://psv4.vkuseraudio.ru/a.mp3','https://psv4.vkuseraudio.ru/a.m3u8'])assert.equal(SocialnetVK.audioURL(url),null);
});
test('current player returns track identity together with source',()=>{
 const raw=[1,2,'https://psv4.vkuseraudio.ru/a.mp3','Title','Artist'];
 const result=vm.runInNewContext(script,{window:{getAudioPlayer:()=>({getCurrentAudio:()=>raw})},navigator:{},document:{querySelectorAll:()=>[]}});
 assert.equal(result.raw.id,'1');
 assert.equal(result.raw.owner_id,'2');
 assert.equal(result.raw.url,raw[2]);
});

test('unresolved raw track uses only a matching single playing source',()=>{
 const raw=[1,2,'unresolved','Title','Artist'];
 const url='https://psv4.vkuseraudio.ru/a.mp3';
 const context={window:{getAudioPlayer:()=>({getCurrentAudio:()=>raw})},navigator:{mediaSession:{metadata:{title:'Title',artist:'Artist'}}},document:{querySelectorAll:()=>[{paused:false,ended:false,readyState:4,currentSrc:url}]}};
 assert.equal(vm.runInNewContext(script,context).url,url);
 context.navigator.mediaSession.metadata.title='Other track';
 assert.equal(vm.runInNewContext(script,context).url,null);
});
test('DOM fallback rejects multiple playing sources',()=>{
 const result=vm.runInNewContext(script,{window:{},navigator:{mediaSession:{metadata:{title:'T',artist:'A'}}},document:{querySelectorAll:()=>[1,2].map(()=>({paused:false,ended:false,readyState:4,currentSrc:'https://psv4.vkuseraudio.ru/a.mp3'}))}});
 assert(result.error);
});
