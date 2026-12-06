const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
require('./core.js');require('./import-tools.js');
const core=SocialnetVK,helper=SocialnetImportTools;
const track=n=>core.track({owner_id:-2,id:n,title:'Track '+n,artist:'Fixture',duration:2,url:'https://audio.vkuseraudio.ru/'+n+'.mp3?token=temporary',cover:'https://sun.userapi.com/'+n+'.jpg?signature=temporary'});
const source=(id=1,title='Same')=>({id:'vk:-2_'+id,title});
const order=(rows,id=1)=>helper.groups(rows).find(g=>g.id==='vk:-2_'+id)?.items.map(t=>t.key);
function storage(){let value={};return{get:async key=>key===null?structuredClone(value):{[key]:structuredClone(value[key])},set:async data=>Object.assign(value,structuredClone(data)),remove:async key=>{for(const k of [].concat(key))delete value[k];},clear:()=>{value={};}};}
test('explicit playlist URLs have stable identity and never retain access keys',()=>{
 for(const url of ['https://vk.ru/music/playlist/-2_3_secret','https://vk.com/audio_playlist-2_3_secret','https://vk.ru/music?z=audio_playlist-2_3_secret','https://vk.ru/music#audio_playlist-2_3_secret'])assert.deepEqual(core.playlistSource(url,'Name'),{id:'vk:-2_3',title:'Name'});
 for(const url of ['https://evil.test/audio_playlist-2_3','https://vk.ru/music?owner=-2&id=3','https://vk.ru/audio-2_3','https://vk.ru/music'])assert.equal(core.playlistSource(url),null);
});
test('equal titles stay separate and rename preserves stable identity and all known members',()=>{
 let items=core.merge([], [track(1),track(2)],'Same',source());
 items=core.merge(items,[track(3)],'Same',source(2));assert.equal(helper.groups(items).length,2);
 items=core.merge(items,[track(2)],'Renamed',source(1,'Renamed'));
 assert.deepEqual(order(items),['-2_1','-2_2']);assert.deepEqual(order(items,2),['-2_3']);
 assert(items.filter(t=>t.key!=='-2_3').every(t=>t.playlistSources['vk:-2_1'].title==='Renamed'));
});
test('overlapping partial scans preserve unseen items, insert new items, and reconcile observed order',()=>{
 let items=core.merge([],[track(1),track(3),track(5)],'',source());
 items=core.merge(items,[track(1),track(2),track(3)],'',source());assert.deepEqual(order(items),['-2_1','-2_2','-2_3','-2_5']);
 items=core.merge(items,[track(3),track(4),track(5)],'',source());assert.deepEqual(order(items),['-2_1','-2_2','-2_3','-2_4','-2_5']);
 items=core.merge(items,[track(5),track(4),track(3),track(2),track(1)],'',source());assert.deepEqual(order(items),['-2_5','-2_4','-2_3','-2_2','-2_1']);
 assert.equal(new Set(order(items)).size,5);
});
test('legacy name membership is superseded only on observed canonical tracks',()=>{
 let items=core.merge([],[track(1),track(2)],'Same');items=core.merge(items,[track(1)],'Same',source());
 assert.equal(helper.groups(items).length,2);assert.deepEqual(items[0].playlists,[]);assert.deepEqual(items[1].playlists,['Same']);
});
test('catalogue survives session loss with metadata only and reacquires fresh sources',async()=>{
 const chrome={storage:{local:storage(),session:storage()}},ctx=vm.createContext({chrome,TextEncoder,SocialnetVK:core});
 vm.runInContext(fs.readFileSync(__dirname+'/catalogue-store.js','utf8'),ctx);const store=ctx.VKCatalogue;
 const items=core.merge([],[track(1),track(2)],'Same',source());items[0].cookie='do-not-store';items[0].grant={token:'do-not-store'};
 await store.write(items);assert.equal((await store.read())[0].url,items[0].url);
 const persisted=JSON.stringify(await chrome.storage.local.get(null));assert(!/https:|temporary|do-not-store|cookie|grant/.test(persisted));
 chrome.storage.session.clear();let restored=await store.read();assert.equal(restored.length,2);assert.equal(restored[0].url,undefined);assert.equal(restored[0].cover,undefined);assert(restored[0].had_cover);assert.deepEqual(Array.from(order(restored)),['-2_1','-2_2']);
 restored=core.merge(restored,[{...track(1),url:'https://audio.vkuseraudio.ru/fresh.mp3'}],'',source(1,'Renamed'));await store.write(restored);
 assert.equal((await store.read())[0].url,'https://audio.vkuseraudio.ru/fresh.mp3');assert.equal((await store.read())[1].url,undefined);
 await store.clear();assert.equal((await store.read()).length,0);
});
test('new server capability is checked and result comparison catches missing/reordered tracks',()=>{
 const caps={version:1,features:['playlist_identity','inspect','duplicates'],minimum_extension:'0.1.44'};
 assert.equal(helper.compatibility(caps),'');assert(helper.compatibility({...caps,features:[]}));assert(helper.compatibility({...caps,minimum_extension:'0.1.45'}));assert(helper.compatibility({version:2}));
 assert.deepEqual(helper.comparePlaylist(['a','b'],['b','a','c']),{missing:[],order_ok:false,extra:1});
 assert.deepEqual(helper.comparePlaylist(['a','b'],['a']),{missing:['b'],order_ok:false,extra:0});
 assert.deepEqual(helper.comparePlaylist(['a','a'],['a','extra']),{missing:[],order_ok:true,extra:1});
 assert(!helper.safeMessage('failed https://host/path?token=SECRET access_token=SECRET').includes('SECRET'));
});
