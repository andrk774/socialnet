// Persist metadata only. Temporary media URLs and tab permissions never survive restart.
globalThis.VKCheckpoint = {
 key: 'vk-transfer-checkpoint-v1',
 clean(queue, source) {
  if (!queue || !Array.isArray(queue.keys) || queue.keys.length > 5000 || queue.keys.some(k => typeof k !== 'string' || !/^-?\d+_\d+$/.test(k))) throw Error('Некорректная очередь.');
  if (!Number.isInteger(queue.index) || queue.index < 0 || queue.index > queue.keys.length) throw Error('Некорректная позиция.');
  if(new Set(queue.keys).size!==queue.keys.length)throw Error('В очереди повторяются идентификаторы.');
  const u = new URL(source);
  if (!SocialnetVK.vkPage(u.href)) throw Error('Неверная страница источника.');
  return {version:1,source:u.origin+u.pathname,keys:[...new Set(queue.keys)],index:queue.index,
   retried:(Array.isArray(queue.retried)?queue.retried:[]).filter(k=>queue.keys.includes(k)).slice(-5000),
   results:(Array.isArray(queue.results)?queue.results:[]).slice(-5000).map(x=>String(x).replace(/https?:\/\/\S+/g,'[ссылка скрыта]').slice(0,500)),updatedAt:Date.now()};
 },
 async save(queue,source){await chrome.storage.local.set({[this.key]:this.clean(queue,source)});},
 async read(){const raw=(await chrome.storage.local.get(this.key))[this.key];if(!raw)return null;try{const q=this.clean(raw,raw.source);q.updatedAt=raw.updatedAt;return q;}catch{return null;}},
 async clear(){await chrome.storage.local.remove(this.key);}
};
