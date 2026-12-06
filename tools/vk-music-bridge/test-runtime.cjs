const vm=require('node:vm'),fs=require('node:fs');
exports.catalogue=chrome=>{
 require('./core.js');const local={};
 chrome.storage.local ||= {get:async()=>local,set:async o=>Object.assign(local,o),remove:async k=>delete local[k]};
 chrome.storage.session.remove ||= async()=>{};
 const c={chrome,SocialnetVK:global.SocialnetVK,TextEncoder};vm.runInNewContext(fs.readFileSync(__dirname+'/catalogue-store.js','utf8'),c);return c.VKCatalogue;
};
