// Installed only for an explicitly started collection, before clicking Play.
(() => {
 const symbol=Symbol.for('socialnet.provenance.v1');
 if(window[symbol])return;
 const state=window[symbol]={records:new Map(),blobs:new Map(),media:new WeakMap(),expected:null};
 const safe=raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&/(^|\.)(vkuseraudio\.(ru|net|com)|useraudio\.(net|com)|vk-cdn\.net)$/.test(u.hostname)?u.href:null;}catch{return null;}};
 const bounded=(map,k,v)=>{map.set(k,v);if(map.size>500)map.delete(map.keys().next().value);};
 const parse=raw=>{if(typeof raw!=='string'||raw.length>2*1024*1024)return null;try{return JSON.parse(raw.replace(/^\uFEFF/,'').trim().replace(/^<!--\s*/,''));}catch{return null;}};
 const jsonType=type=>/^(application\/(?:[\w.+-]*\+)?json|text\/(?:plain|html))(?:\s*;|\s*$)/i.test(type||'');
 const visit=root=>{
  const queue=[root],seen=new WeakSet();let count=0,decoded=0;
  while(queue.length&&count++<5000){
   let x=queue.shift();
   // Source responses can wrap records in JSON strings. Decode data only: never
   // execute response text or evaluate JavaScript returned by the page.
   if(typeof x==='string'&&/^(?:\s|\uFEFF)*(?:\[|\{|<!--)/.test(x)){
    decoded+=x.length;if(decoded>2*1024*1024)continue;x=parse(x);
   }
   if(!x||typeof x!=='object'||seen.has(x))continue;seen.add(x);
   const a=Array.isArray(x),id=a?x[0]:x.id,owner=a?x[1]:x.owner_id,url=safe(a?x[2]:x.url);
   const title=a?x[3]:x.title,artist=a?x[4]:x.artist;
   if(/^\d+$/.test(String(id))&&/^-?\d+$/.test(String(owner))&&typeof title==='string'&&typeof artist==='string'&&url){
    bounded(state.records,`${owner}_${id}`,{url,time:Date.now(),duration:Number(a?x[5]:x.duration)||null});
   }
   for(const v of Object.values(x).slice(0,200))if(v&&(typeof v==='object'||typeof v==='string'))queue.push(v);
  }
 };
 // Only JSON responses from source audio endpoints are inspected, never credentials.
 const audioEndpoint=raw=>{try{const u=new URL(raw,location.href);return /(^|\.)vk\.(ru|com)$/.test(u.hostname)&&(/\/al_audio\.php$/.test(u.pathname)||/\/method\/audio\./.test(u.pathname));}catch{return false;}};
 if(typeof fetch==='function'){
  const original=window.fetch;
  window.fetch=async function(...args){
   const response=await Reflect.apply(original,this,args);
   if(audioEndpoint(response.url)&&response.ok&&jsonType(response.headers.get('content-type'))&&Number(response.headers.get('content-length'))<=2*1024*1024){
    const clone=response.clone();void (async()=>{
     const reader=clone.body?.getReader();if(!reader)return;let size=0,parts=[];
     try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();return;}parts.push(value);}
      const all=new Uint8Array(size);let at=0;for(const p of parts){all.set(p,at);at+=p.length;}visit(parse(new TextDecoder().decode(all)));
     }catch{}finally{reader.releaseLock();}
    })();
   }
   return response;
  };
 }
 if(typeof XMLHttpRequest!=='undefined'){
  const open=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(...args){
   if(audioEndpoint(args[1]))this.addEventListener('load',()=>{try{
    if(this.status<200||this.status>=300||!audioEndpoint(this.responseURL))return;
    if(this.responseType==='json')visit(this.response);
    else if((!this.responseType||this.responseType==='text')&&jsonType(this.getResponseHeader('content-type')))visit(parse(this.responseText));
   }catch{}},{once:true});
   return Reflect.apply(open,this,args);
  };
 }
 // Preserve exact Response -> Blob -> object URL provenance. No timing guesses.
 if(typeof Response!=='undefined'&&typeof URL.createObjectURL==='function'){
  const origins=new WeakMap(),blob=Response.prototype.blob,create=URL.createObjectURL,revoke=URL.revokeObjectURL;
  Response.prototype.blob=async function(...args){const b=await Reflect.apply(blob,this,args),url=safe(this.url);if(url)origins.set(b,url);return b;};
  URL.createObjectURL=function(b){const result=Reflect.apply(create,this,[b]);if(origins.has(b))bounded(state.blobs,result,origins.get(b));return result;};
  URL.revokeObjectURL=function(url){state.blobs.delete(url);return Reflect.apply(revoke,this,[url]);};
 }
 if(typeof HTMLMediaElement!=='undefined'){
  const watch=media=>{
   if(media.tagName!=='AUDIO'||state.media.has(media))return;
   const entry={event:'discovered',time:Date.now(),src:media.currentSrc};state.media.set(media,entry);
   for(const name of ['play','playing','loadedmetadata','emptied'])media.addEventListener(name,()=>{
    entry.event=name;entry.time=Date.now();entry.src=media.currentSrc;
   });
  };
  const play=HTMLMediaElement.prototype.play,load=HTMLMediaElement.prototype.load;
  HTMLMediaElement.prototype.play=function(...a){watch(this);return Reflect.apply(play,this,a);};
  HTMLMediaElement.prototype.load=function(...a){watch(this);return Reflect.apply(load,this,a);};
  document.querySelectorAll('audio').forEach(watch);
  state.watch=watch;
 }
})();
