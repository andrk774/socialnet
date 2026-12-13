const {test}=require('node:test');
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
require('./core.js');
function setup(records){
 const elements=new Map(),sent=[];
 const element=id=>{if(!elements.has(id))elements.set(id,{value:'',pause(){},load(){},removeAttribute(){},replaceChildren(){},append(){}});return elements.get(id);};
 const chrome={tabs:{query:async()=>[{id:1,url:'https://vk.ru/audio'}]},runtime:{sendMessage:async m=>{sent.push(m);return {items:[],available:1};}},scripting:{executeScript:async o=>[{result:o.files[0]==='playing.js'?records.shift():o.files[0]==='collect.js'?{items:[]}:[]}]}};
 vm.runInNewContext(fs.readFileSync(__dirname+'/popup.js','utf8'),{SocialnetVK,chrome,confirm:()=>true,URL,document:{getElementById:element,querySelectorAll:()=>[],createElement:()=>({})}});
 return {element,sent};
}
const record=(id,url='https://psv4.vkuseraudio.ru/a.mp3')=>({raw:{id,owner_id:2,title:'Song',artist:'Artist',url}});
test('add current saves exact stable record',async()=>{const s=setup([record(1),record(1)]);await s.element('playing').onclick();assert.equal(s.sent.find(m=>m.op==='collect').items[0].key,'2_1');});
test('add current refuses a changed song',async()=>{const s=setup([record(1),record(3)]);await s.element('playing').onclick();assert(!s.sent.some(m=>m.op==='collect'));assert.match(s.element('status').textContent,/сменился/);});
test('placeholder opens discovery without binding a network file',async()=>{const r=record(1,'https://vk.ru/mp3/audio_api_unavailable.mp3');const s=setup([r,r,r]);await s.element('playing').onclick();assert(s.sent.some(m=>m.op==='networkAudio'));assert(!s.sent.some(m=>m.op==='collect'));assert.match(s.element('status').textContent,/Наблюдение/);});
