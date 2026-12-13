const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),test=require('node:test');
const ctx={URL};vm.runInNewContext(fs.readFileSync(__dirname+'/core.js','utf8'),ctx);const c=ctx.SocialnetVK;
test('prefer the largest supplied cover, reject unknown hosts and preserve signed URL',()=>{
 const high='https://sun.vkuserphoto.ru/cover.jpg?size=1200x1200&sig=unchanged';
 assert.equal(c.bestCover(['https://sun.vkuserphoto.ru/cover.jpg?size=68x68',{src:high,sizes:'1200x1200'},{src:'https://evil.test/a',sizes:'4000x4000'}]),high);
 assert.equal(c.bestCover([null,undefined,'broken']),null);
});
test('cover hosts are exact, credential-free and HTTPS only',()=>{
 assert.equal(c.coverURL('https://sun9-40.vkuserphoto.ru/a.jpg?size=68x68'),'https://sun9-40.vkuserphoto.ru/a.jpg?size=68x68');
 for(const url of ['http://sun.vkuserphoto.ru/a.jpg','https://vkuserphoto.ru.evil.test/a.jpg','https://u:p@sun.vkuserphoto.ru/a.jpg','https://127.0.0.1/a.jpg','data:image/png;base64,AA','https://sun.vkuserphoto.ru:444/a.jpg'])assert.equal(c.coverURL(url),null);
});
test('audio-only refresh preserves previously collected cover',()=>{
 const t=c.track({id:1,owner_id:2,title:'T',cover:'https://sun.vkuserphoto.ru/a.jpg'});
 const merged=c.merge([t],[{...t,cover:null,url:'https://psv4.vkuseraudio.ru/a.mp3'}],'');
 assert.equal(merged[0].cover,t.cover);
});

test('repeated scanning cannot downgrade a player cover to a row thumbnail',()=>{
 const high='https://sun.vkuserphoto.ru/full.jpg?signature=keep',low='https://sun.vkuserphoto.ru/row.jpg';
 const t={key:'2_1',title:'T',cover:high,cover_width:1200,cover_height:1200};
 const merged=c.merge([t],[{...t,cover:low,cover_width:68,cover_height:68}],'');
 assert.equal(merged[0].cover,high);assert.equal(merged[0].cover_width,1200);
 const fresh=c.merge(merged,[{...t,cover:high+'&fresh=1'}],'');assert.equal(fresh[0].cover,high+'&fresh=1');
});

test('legacy URL dimensions also prevent a downgrade and unknown dimensions do not displace known quality',()=>{
 const high='https://sun.vkuserphoto.ru/full.jpg?size=1200x1200',t={key:'2_1',title:'T',cover:high};
 assert.equal(c.merge([t],[{...t,cover:'https://sun.vkuserphoto.ru/row.jpg?size=68x68'}],'')[0].cover,high);
 assert.equal(c.merge([t],[{...t,cover:'https://sun.vkuserphoto.ru/unknown.jpg'}],'')[0].cover,high);
});

test('collector preserves srcset resolution through later catalogue merges',()=>{
 const low='https://sun.vkuserphoto.ru/low.jpg',high='https://sun.vkuserphoto.ru/high.jpg?sig=unchanged';
 const img={currentSrc:low,naturalWidth:68,naturalHeight:68,getAttribute:n=>n==='srcset'?`${low} 68w, ${high} 1200w`:null};
 const row={getAttribute:()=> '12_34',querySelector:s=>s==='img'?img:s.startsWith('a[href^="/audio"')?{textContent:'T'}:null,querySelectorAll:()=>[{textContent:'A'}]};
 const context={SocialnetVK:c,location:{href:'https://vk.ru/audios12'},document:{querySelectorAll:s=>s==='[data-audio]'?[]:[row]}};
 const first=vm.runInNewContext(fs.readFileSync(__dirname+'/collect.js','utf8'),context).items;
 assert.equal(first[0].cover,high);assert.equal(first[0].cover_width,1200);
 img.getAttribute=()=>null;
 const next=vm.runInNewContext(fs.readFileSync(__dirname+'/collect.js','utf8'),context).items;
 assert.equal(c.merge(first,next,'')[0].cover,high);
});

test('size metadata is finite, bounded and tied to an allowed cover URL',()=>{
 const value=c.coverFields([{src:'https://evil.test/a.jpg',width:16000,height:16000},{src:'https://sun.vkuserphoto.ru/a.jpg',width:Infinity,height:-1}]);
 assert.equal(value.cover_width,0);assert.equal(value.cover_height,0);assert.equal(value.cover,'https://sun.vkuserphoto.ru/a.jpg');
});
test('modern collector binds each thumbnail to its own track',()=>{
 const row=(id)=>({getAttribute:()=>`12_${id}`,querySelector:s=>s==='img'?{currentSrc:`https://sun.vkuserphoto.ru/${id}.jpg`}:s.startsWith('a[href^="/audio"')?{textContent:`Track ${id}`}:null,querySelectorAll:()=>[{textContent:'Artist'}]});
 const context={SocialnetVK:c,location:{href:'https://vk.ru/audios12'},document:{querySelectorAll:s=>s==='[data-audio]'?[]:[row(1),row(2)]}};
 const result=vm.runInNewContext(fs.readFileSync(__dirname+'/collect.js','utf8'),context);
 assert.equal(result.items[0].cover,'https://sun.vkuserphoto.ru/1.jpg');assert.equal(result.items[1].cover,'https://sun.vkuserphoto.ru/2.jpg');
});
test('cover transfer uses paired catalogue URL and omits cookies',async()=>{
 let connected,receive,requested;
 const stored={allowed:{tabId:7,origin:'http://localhost:8080',until:Date.now()+60000},catalogue:[{key:'1_2',cover:'https://sun.vkuserphoto.ru/cover.jpg'}]};
 const chrome={runtime:{id:'test',onMessage:{addListener:()=>{}},onConnect:{addListener:f=>connected=f}},storage:{session:{get:async k=>({[k]:stored[k]})}}};
 const done=new Promise((resolve,reject)=>{
  const context={chrome,VKCatalogue:require('./test-runtime.cjs').catalogue(chrome),SocialnetVK:c,importScripts:()=>{},URL,AbortController,setTimeout,clearTimeout,btoa:s=>Buffer.from(s,'binary').toString('base64'),fetch:async(url,opts)=>{requested={url,opts};return new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/jpeg'}});}};
  vm.runInNewContext(fs.readFileSync(__dirname+'/background.js','utf8'),context);
  connected({name:'vk-audio',sender:{id:'test',frameId:0,url:'http://localhost:8080/music',tab:{id:7}},onMessage:{addListener:f=>receive=f},onDisconnect:{addListener:()=>{}},postMessage:m=>{if(m.type==='chunk')queueMicrotask(()=>receive({op:'ack'}));else if(m.type==='error')reject(Error(m.error));else if(m.type==='done')resolve(m);}});
 });
 receive({op:'cover',key:'1_2',url:'https://evil.test/ignored'});
 const result=await done;assert.equal(result.ext,'jpg');assert.equal(result.bytes,3);
 assert.equal(requested.url,stored.catalogue[0].cover);assert.equal(requested.opts.credentials,'omit');assert.equal(requested.opts.redirect,'error');
});
