// Run after make web. All requests are intercepted. Browser AI, voice, and
// provider responses are fixtures. The offline classifier and EXIF reader run
// unmodified, including in Chromium disconnected from the network.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../static');
const api=`export class ApiError extends Error {}
export async function get(path){window.probes.push(path);return {text:true}}
export async function post(path,body){window.sent.push({path,body});return {text:'cloud answer'}}`;
const html=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/ai-chat.css">
<div id="app"></div><script type="module">
import{h,render}from'/vendor/preact/index.js';import{AIChatPage}from'/app/ai-chat.js';
window.sent=[];window.probes=[];
render(h(AIChatPage,{offlineOnly:location.search.includes("cold")}),document.getElementById('app'));
</script></html>`;

function geotaggedJPEG() {
  // Two EXIF axis tags, each with DMS rationals.
  const b=Buffer.alloc(160);
  b.write('ffd8ffe1009c45786966000049492a00','hex');
  const short=(pos,n)=>b.writeUInt16LE(n,12+pos);
  const long=(pos,n)=>b.writeUInt32LE(n,12+pos);
  function field(pos,tag,kind,n,data) {short(pos,tag);short(pos+2,kind);long(pos+4,n);long(pos+8,data)}
  long(4,8);short(8,1);field(10,0x8825,4,1,26);short(26,4);
  field(28,1,2,2,78);field(40,2,5,3,80);field(52,3,2,2,69);field(64,4,5,3,104);
  [48,51,30,2,17,40].forEach((n,i)=>{long(80+8*i,n);long(84+8*i,1)});
  return [...b];
}

(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{
  const context=await browser.newContext({viewport:{width:350,height:850},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  page.setDefaultTimeout(4000);
  const errors=[],unexpected=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    const {origin,pathname:p}=new URL(route.request().url());
    if(origin!=='http://127.0.0.1') {unexpected.push(p);return route.abort()}
    const js=body=>route.fulfill({contentType:'text/javascript',body});
    if(p==='/') return route.fulfill({contentType:'text/html',body:html});
    if(p==='/app/api.js') return js(api);
    if(p==='/app/ui.js') return js('export function ErrorLine(){return null}');
    const file=path.resolve(root,'.'+p);
    if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){unexpected.push(p);return route.abort()}
    return route.fulfill({path:file});
  });
  await page.addInitScript(()=>{
    const fake=(key,value)=>Object.defineProperty(window,key,{value,configurable:true});
    fake('SpeechRecognition',undefined);fake('webkitSpeechRecognition',undefined);
    fake('LanguageModel',undefined);fake('BarcodeDetector',undefined);
    if(location.search.includes('missing')){
      fake('LanguageModel',{availability:async()=>'downloadable',create:async()=>{window.attempted=true}});
      fake('webkitSpeechRecognition',class{start(){window.recorded=true}});
      return;
    }
    if(!location.search.includes('mock'))return;
    window.disposed=0;window.created=0;window.read=[];
    fake('LanguageModel',{
      availability:async options=>options.expectedOutputs[0].languages[0]==='en'?'available':'unavailable',
      create:async options=>{
        window.created++;
        return {
          prompt:async turns=>{
            const input=turns.at(-1).content;
            if(typeof input==='string')return 'local '+turns.length+' '+input;
            if(input[1].value instanceof ImageBitmap)return input[0].value.includes('landmark')?'Possible landmark':'Ball <img src=x>';
            throw Error('missing image');
          },
          destroy(){window.disposed++}
        }
      }
    });
    class Input{
      static async available(options){return options.processLocally?'available':'unavailable'}
      get processLocally(){return this.local}
      set processLocally(value){this.local=value}
      start(){if(!this.local)throw Error();this.onresult({results:[[{transcript:'Манго, который час?'}]]})}
      abort(){}
    }
    fake('SpeechRecognition',Input);
    fake('speechSynthesis',Object.assign(new EventTarget(),{
      getVoices:()=>[{lang:'ru-RU',localService:false},{lang:'ru-RU',localService:true}],
      speak(item){window.read.push([item.text,item.voice.localService]);item.onend()},cancel(){}
    }));
    fake('SpeechSynthesisUtterance',class{constructor(text){this.text=text}});
  });
  const button=name=>page.getByRole('button',{name,exact:true});
  const prompt=page.getByLabel('Сообщение ИИ');
  const answer=page.locator('.ai-chat-assistant p');
  await page.goto('http://127.0.0.1/?cold');
  await prompt.waitFor();
  await page.evaluate(()=>import('/app/ai-photo.js').then(m=>window.cameraPlace=m.cameraPlace));
  await context.setOffline(true);
  assert.equal(await button('Облако').count(),0);
  for(const [cmd,expected] of [
    ['Манго, хештеги: утро в горах, утро на море',/^#утро #горах #море$/],
    ['Пост: Книжный клуб. Встреча в 19:00.',/Книжный клуб\.\n\nВстреча в 19:00\./],
    ['Сократи: Цветут сады. Сады у реки. Снег растаял.',/^Цветут сады\.$/],
    ['Манго, напиши пост про велопрогулку в 18:30',/велопрогулку в 18:30/],
    ['Помощь',/команд/]
  ]){
    await prompt.fill(cmd); await button('Выполнить').click();
    assert.match(await answer.last().textContent(),expected);
  }
  const gps=await page.evaluate(values=>{
    const data=Uint8Array.from(values);
    return [cameraPlace(data.buffer),cameraPlace(data.slice(0,40).buffer)];
  },geotaggedJPEG());
  assert.match(gps[0],/Эйфелева/);assert.equal(gps[1],undefined);
  assert.deepEqual(await page.evaluate(()=>[sent,probes]),[[],[]]);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await context.setOffline(false);
  await page.goto('http://127.0.0.1/?missing&mode=device');
  await page.getByText(/Языковая модель браузера не установлена/).waitFor();
  assert.equal(await button('Модель браузера').count(),0);
  assert.equal(await button('Надиктовать').count(),0);
  assert(!await page.evaluate(()=>window.recorded||window.attempted));
  await page.goto('http://127.0.0.1/?mock&mode=device');
  await button('Надиктовать').click();
  assert.equal(await prompt.inputValue(),'Манго, который час?');
  assert.deepEqual(await page.evaluate(()=>[sent,probes]),[[],[]]);
  await button('Выполнить').click();await button('Озвучить ответ').click();
  assert.deepEqual(await page.evaluate(()=>read),[[await answer.textContent(),true]]);
  await prompt.fill('личный черновик');
  await page.locator('.ai-device-photo summary').click();
  const png=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await button('Предметы в кадре').click();
  const result=page.locator('.ai-device-result');
  assert.equal(await result.textContent(),'Ball <img src=x>');assert.equal(await result.locator('img').count(),0);
  await button('Место и достопримечательность').click();
  await page.getByText('Possible landmark',{exact:true}).waitFor();
  await button('Модель браузера').click();
  assert.equal(await prompt.inputValue(),'');
  await prompt.fill('private input');await button('Выполнить').click();
  assert.equal(await answer.textContent(),'local 1 private input');
  assert.deepEqual(await page.evaluate(()=>[created,disposed,sent,probes]),[3,3,[],[]]);
  await button('Облако').click();await button('Отправить').waitFor();
  assert.equal(await prompt.inputValue(),'');
  assert.equal(await answer.count(),0);
  await prompt.fill('cloud draft');
  await context.setOffline(true);
  await page.waitForFunction(()=>document.querySelector('#ai-prompt')?.disabled);
  await button('На устройстве').click();
  assert.equal(await prompt.inputValue(),'личный черновик');
  await context.setOffline(false);
  await button('Облако').click();
  assert.equal(await prompt.inputValue(),'cloud draft');
  await prompt.fill('public');await button('Отправить').click();await answer.waitFor();
  assert.deepEqual(await page.evaluate(()=>sent),[{path:'/ai/generate',body:{kind:'chat',prompt:'public',history:[]}}]);
  await button('На устройстве').click();
  assert.equal(await prompt.inputValue(),'личный черновик');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  console.log('PASS: offline commands, EXIF bounds and landmark hint, isolated histories and drafts, synthetic vision, on-device speech and text model, mobile width.');
 } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
