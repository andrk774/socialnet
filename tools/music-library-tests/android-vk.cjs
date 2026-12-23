// Run with Playwright and Chromium. ANDROID_APK optionally checks the actual packaged assets.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {execFileSync}=require('node:child_process');
const {test}=require('node:test');

function asset(name){
  const file=path.resolve(__dirname,name==='scan'
    ? '../../android-native/app/src/main/assets/vk-import/scan.js'
    : '../music-bridge/'+name+'.js');
  const source=fs.readFileSync(file,'utf8');
  if(!process.env.ANDROID_APK)return source;
  const packed=execFileSync('unzip',['-p',process.env.ANDROID_APK,'assets/vk-import/'+name+'.js'],{encoding:'utf8'});
  assert.equal(packed,source,name+' differs from source');
  return packed;
}

test('VK list scanning in the Android page wrapper',async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:780},serviceWorkers:'block'});
  await page.route('**/*',route=>route.fulfill({contentType:'text/html',body:'<html><body></body></html>'}));
  await page.goto('https://vk.ru/audio');
  const expr=name=>asset(name).trim().replace(/;$/,'');
  const script='(()=>{ '+asset('core')+';const list='+expr('collect')+';const current='+expr('playing')+';return ('+asset('scan')+')(list,current);})()';
  const scan=async html=>{
    await page.evaluate(h=>{document.body.innerHTML=h},html);
    const result=await page.evaluate('(()=>{try{return {value:('+script+')}}catch(e){return {error:String(e.message)}}})()');
    assert.ok(result.value,result.error);
    return result.value;
  };
  const modern='<div data-audio-id="-42_17" data-testentitytag="audio"><a href="/audio-42_17">Трек</a><a href="/artist/123">Группа</a></div>';
  const legacy='<section data-audio=\'[1,2,"","Song","Artist"]\'></section>';
  const links='<div><span><a href="https://vk.ru/audio-1_20">Дуэт</a></span><div><a href="/artist/1">Один</a>, <a href="/artist/2">Два</a></div></div>';
  await t.test('legacy and modern rows, duplicate scan results',async()=>{
    const r=await scan(modern+legacy+modern);
    assert.deepEqual(r.items.map(x=>[x.key,x.title,x.artist]),[['2_1','Song','Artist'],['-42_17','Трек','Группа']]);
  });
  await t.test('fresh list, public links with two performers and no audio',async()=>{
    const r=await scan(links);
    assert.deepEqual(r.items.map(x=>[x.key,x.title,x.artist,x.url,x.stream]),[['-1_20','Дуэт','Один, Два',null,null]]);
    assert.equal(r.truncated,false);
  });
  await t.test('empty rescan discards previous rows',async()=>{
    assert.deepEqual((await scan('')).items,[]);
  });
  await t.test('reject ambiguous, hidden and external links',async()=>{
    const html='<div><a href="/audio1_1">A</a><a href="/audio1_2">B</a><a href="/artist/3">C</a></div>'+
      '<div hidden>'+links+'</div>'+links.replace('vk.ru','example.org');
    assert.deepEqual((await scan(html)).items,[]);
  });
  await t.test('bound response size before returning to Android',async()=>{
    const r=await scan(Array.from({length:201},(_,i)=>modern.replaceAll('-42_17','-42_'+i)).join(''));
    assert.equal(r.items.length,200);
    assert.equal(r.truncated,true);
    assert.equal(r.items.at(-1).key,'-42_199');
  });
});
