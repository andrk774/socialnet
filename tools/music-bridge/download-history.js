// Persistent audio receipts contain source IDs and browser download IDs, never URLs.
globalThis.AudioDownloadHistory={
 async check(key,kind='audio'){
  if(!/^-?\d+_\d+$/.test(key))throw Error('Некорректный ID трека.');
  const slot=`downloaded${kind==='cover'?'Cover':'Audio'}:${key}`,saved=(await chrome.storage.local.get(slot))[slot];
  const suffix=kind==='cover'?'_cover( \\(\\d+\\))?\\.(jpg|jpeg|png|webp|gif)':'( \\(\\d+\\))?\\.(mp3|aac|m4a|ogg|flac|wav)';
  const files=await chrome.downloads.search({filenameRegex:`[\\\\/]socialnet-(?:music|vk)[\\\\/].*_${key}${suffix}$`});
  if(saved?.id){const found=await chrome.downloads.search({id:saved.id});files.push(...found);}
  if(files.some(f=>f.state==='in_progress'))return 'downloading';
  const present=files.find(f=>f.state==='complete'&&f.exists===true);
  if(present){await chrome.storage.local.set({[slot]:{id:present.id,complete:true}});return 'complete';}
  if(files.some(f=>f.state==='complete'&&f.exists!==false))return 'unknown';
  if(files.some(f=>f.exists===false||f.state==='interrupted'))return null;
  // Cleared browser history cannot prove file existence. Explicit retry is available.
  return saved?'unknown':null;
 },
 async start(key,options,{force=false,kind='audio'}={}){
  return navigator.locks.request(`socialnet-${kind}:${key}`,async()=>{
   const state=await this.check(key,kind);if(state==='downloading'||(state&&!force))return {skipped:true,state};
   const id=await chrome.downloads.download(options);
   await chrome.storage.local.set({[`downloaded${kind==='cover'?'Cover':'Audio'}:${key}`]:{id}});
   return {id};
  });
 }
};
chrome.downloads.onChanged.addListener(delta=>{
 if(delta.state?.current!=='complete')return;
 void chrome.downloads.search({id:delta.id}).then(async files=>{
  const match=files[0]?.filename?.match(/[\\/]socialnet-(?:music|vk)[\\/].*_(-?\d+_\d+)(_cover)?(?: \(\d+\))?\.(?:mp3|aac|m4a|ogg|flac|wav|jpg|jpeg|png|webp|gif)$/i);
  if(match)await chrome.storage.local.set({[`downloaded${match[2]?'Cover':'Audio'}:${match[1]}`]:{id:delta.id,complete:true}});
 }).catch(()=>{});
});
