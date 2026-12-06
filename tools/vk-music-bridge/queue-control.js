// Queue checkpoints contain IDs and progress only, never media URLs.
const queueSlot=id=>`musicQueue:${id}`;
async function queueCommand(m,sender){
 if(sender.id!==chrome.runtime.id||sender.frameId!==0||!core.vkPage(sender.url)||!sender.tab?.id)throw Error('Недопустимая вкладка.');
 const id=sender.tab.id,slot=queueSlot(id);
 const {autoSource}=await chrome.storage.session.get('autoSource');
 if(!autoSource||autoSource.tabId!==id||autoSource.until<=Date.now())throw Error('Автосбор отключён.');
 const saved=(await chrome.storage.session.get(slot))[slot];
 if(m.op==='queueStop'){await chrome.storage.session.remove(slot);return {};}
 if(m.op==='queueGet')return {queue:saved||null};
 if(m.op==='queueSave'){
  const q=m.queue;
  const clean=VKCheckpoint.clean(q,sender.url);
  await VKCheckpoint.save(clean,sender.url);
  await chrome.storage.session.set({[slot]:{...clean,until:autoSource.until}});return {};
 }
 if(m.op==='trackPrepare'){
  if(! /^-?\d+_\d+$/.test(m.key))throw Error('Некорректный ID.');
  const downloaded=await AudioDownloadHistory.check(m.key);
  if(downloaded)return {skip:true,reason:downloaded==='complete'?'уже скачан':'уже скачивается'};
  await networkAudio(id);
  await chrome.scripting.executeScript({target:{tabId:id},world:'MAIN',files:['observe.js','playing.js']});
  await chrome.scripting.executeScript({target:{tabId:id},world:'MAIN',func:key=>{
   const state=window[Symbol.for('socialnet.provenance.v1')];if(!state)return;
   let a;try{a=window.getAudioPlayer?.().getCurrentAudio?.();}catch{}
   const prior=Array.isArray(a)?`${a[1]}_${a[0]}`:a?`${a.owner_id}_${a.id}`:null;
   const elements=new Set([...document.querySelectorAll('audio'),...(window[Symbol.for('socialnet.audio-elements.v1')]?.elements||[])]);
   state.expected={key,prior,time:Date.now(),sources:new Set([...elements].map(a=>a.currentSrc).filter(Boolean))};
  },args:[m.key]});
  await chrome.storage.session.set({[`trackAttempt:${id}`]:{key:m.key,time:Date.now()}});
  return {};
 }
 if(m.op==='queueReload'){
  if(!saved||saved.keys[saved.index]!==m.key||saved.retried.includes(m.key))return {retry:false};
  saved.retried.push(m.key);saved.resume=true;
  await chrome.storage.session.set({[slot]:saved});
  await networkAudio(id);
  await chrome.tabs.reload(id,{bypassCache:true});return {retry:true};
 }
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
 if(!['queueGet','queueSave','queueStop','queueReload','trackPrepare'].includes(m.op))return;
 const task=writes.then(()=>queueCommand(m,sender));writes=task.catch(()=>{});
 task.then(reply,e=>reply({error:e.message}));return true;
});
chrome.tabs.onUpdated.addListener((id,change)=>{
 if(change.status!=='complete')return;
 const task=writes.then(async()=>{
  const slot=queueSlot(id),saved=(await chrome.storage.session.get(slot))[slot];
  if(!saved?.resume||saved.until<=Date.now())return;
  const tab=await chrome.tabs.get(id);if(!core.vkPage(tab.url)){await chrome.storage.session.remove(slot);return;}
  saved.resume=false;await chrome.storage.session.set({[slot]:saved});
  await chrome.scripting.executeScript({target:{tabId:id},world:'MAIN',files:['observe.js','playing.js']});
  await chrome.scripting.executeScript({target:{tabId:id},files:['core.js','auto-click.js']});
 });writes=task.catch(()=>{});
});
