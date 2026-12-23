const vm = require('node:vm');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const code = fs.readFileSync(__dirname+'/../static/app/purchase-attempt.js','utf8');
const records = new Map();
const storage = {
  setItem: (k,v)=>records.set(k,v),
  getItem: k=>records.get(k),
  removeItem: k=>records.delete(k),
};
function tab(sessionStorage){
  const ctx = vm.createContext({crypto, sessionStorage});
  vm.runInContext(code.replaceAll('export function','function'),ctx);
  return ctx;
}
const a = tab(storage);
const key = a.startPurchase(7,'coins_100');
assert.equal(a.startPurchase(7,'coins_100'),key);
const b = tab(storage);
assert.equal(b.startPurchase(7,'coins_100'),key);
assert.notEqual(b.startPurchase(8,'coins_100'),key);
assert.notEqual(b.startPurchase(7,'coins_550'),key);
for(const state of ['created','pending']){
  b.trackPurchase(7,'coins_100',key,'one',state);
  b.finishPurchase(7,'coins_100','one',state);
  b.finishPurchase(7,'coins_100','other','succeeded');
  assert.equal(tab(storage).startPurchase(7,'coins_100'),key);
}
b.finishPurchase(7,'coins_100','one','succeeded');
const next=b.startPurchase(7,'coins_100');
assert.notEqual(next,key);
b.trackPurchase(7,'coins_100',key,'one','canceled');
assert.equal(b.startPurchase(7,'coins_100'),next);
b.trackPurchase(7,'coins_100',next,'two','canceled');
assert.notEqual(b.startPurchase(7,'coins_100'),next);
const privateTab=tab(undefined);
assert.equal(privateTab.startPurchase(1,'coins_100'),privateTab.startPurchase(1,'coins_100'));
console.log('Checkout retry keys, reloads, account scope and terminal states OK');
