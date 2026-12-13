const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
async function run({total=1000,fail=false,stopAt=0}={}){
 let offset=0,round=0;const seen=new Set(),elements=[];
 const element=()=>{const e={style:{},append(){},remove(){}};elements.push(e);return e;};
 const scroller={get scrollTop(){return offset},clientHeight:25,scrollHeight:total,scrollBy(){offset=Math.min(total-25,offset+25)}};
 const ctx=vm.createContext({location:{href:'https://vk.ru/audios2'},getComputedStyle:()=>({overflowY:'auto'}),document:{title:fail?'Ошибка 500':'Музыка',querySelector:()=>null,scrollingElement:scroller,createElement:element,body:element()},SocialnetVK:{vkPage:()=>true,collect:()=>({items:Array.from({length:25},(_,i)=>({key:'2_'+(offset+i)}))})},chrome:{runtime:{sendMessage:async m=>{m.items.forEach(t=>seen.add(t.key));return{count:seen.size,available:0}}}},setTimeout:fn=>{if(++round===stopAt)ctx.__snLibraryScan.stop();fn();}});
 const source=fs.readFileSync(__dirname+'/scan-library.js','utf8').replace(/^void\(/,'(');
 await vm.runInContext(source,ctx);return {seen,elements,ctx,round};
}
test('scroll scan accumulates 1000 virtualized rows rather than only final visible page',async()=>{const s=await run();assert.equal(s.seen.size,1000);assert.equal(s.ctx.__snLibraryScan,null);assert(s.elements.some(e=>e.textContent?.includes('полнота медиатеки автоматически не подтверждена')));});
test('source error prevents collection and scrolling',async()=>{const s=await run({fail:true});assert.equal(s.seen.size,0);assert.equal(s.round,0);});
test('stop interrupts further collection',async()=>{const s=await run({stopAt:2});assert.equal(s.seen.size,50);assert.equal(s.round,2);});
