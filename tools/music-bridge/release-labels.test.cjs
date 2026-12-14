const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {version}=require('./manifest.json');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');

test('music transfer windows and reports identify the installed release',()=>{
  for(const page of ['popup.html','lookup.html']){
    assert.equal(read(page).match(/class="version">([^<]+)</)?.[1],version,page);
  }
  for(const file of ['import-tools.js','auto-import.js']){
    assert.ok(read(file).includes("version:'"+version+"'"),file);
  }
  assert.match(read('popup.js'),/chrome\.runtime\.getManifest\(\)\.version/);
  assert.doesNotMatch(read('diagnose.js'),/Диагностика[^\n]*\d+\.\d+\.\d+/);
});

test('music transfer entry point and provider messages are readable',()=>{
  assert.match(read('popup.html'),/<h1>Перенос музыки<\/h1>/);
  for(const name of fs.readdirSync(__dirname).filter(name=>/\.(?:html|js)$/.test(name))){
    assert.doesNotMatch(read(name),/(?:[Вв] источника |источника → |Обновите источника|['"`>]источника не (?:выдал|вернул|ответил|отдал|загрузил))/u,name);
  }
});
