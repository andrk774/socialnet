const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
async function setup(count,queue=null,skip=false){
 let clicks=0,callback=null,time=0,state='waiting',cancel=0;
 const button={isConnected:true,disabled:false,closest(){return null;},click(){clicks++;}};
 const rows=Array.from({length:count},(_,i)=>({getAttribute:n=>n==='data-audio-id'?'1_'+i:null,querySelector:()=>button}));
 const element=()=>({style:{},append(){},remove(){}});
 const operations=[];
 const ctx=vm.createContext({Date:{now:()=>time},chrome:{runtime:{sendMessage:async m=>{operations.push(m.op);if(m.op==='trackPrepare'&&skip)return {skip:true,reason:'??? ???????'};if(m.op==='queueGet')return {queue};if(m.op==='trackCancel'){cancel++;return {};}return {state};}}},SocialnetVK:{vkPage:()=>true},location:{href:'https://vk.ru/audios1'},document:{querySelectorAll:()=>rows,createElement:element,body:element()},window:{addEventListener(){}},alert(){},setTimeout(f,ms){assert.equal(ms,1000);callback=f;return 1;},clearTimeout(){callback=null;}});
 await vm.runInContext(fs.readFileSync(__dirname+'/auto-click.js','utf8'),ctx);
 await new Promise(resolve=>setImmediate(resolve));
 return {ctx,button,operations,get clicks(){return clicks;},set state(s){state=s;},async tick(ms=1000){time+=ms;const f=callback;callback=null;await f?.();}};
}
test('waits for file completion, not fifteen seconds',async()=>{const s=await setup(2);await s.tick(15000);assert.equal(s.clicks,1);s.state='downloading';await s.tick(15000);assert.equal(s.clicks,1);s.state='complete';await s.tick();assert.equal(s.clicks,2);});
test('missing URL requests retry then advances if retry unavailable',async()=>{const s=await setup(2);await s.tick(59000);assert.equal(s.clicks,1);await s.tick(1000);assert.equal(s.clicks,2);assert(s.operations.includes('queueReload'));});
test('stop prevents later clicks',async()=>{const s=await setup(3);s.ctx.__snClicker.stop();await s.tick();assert.equal(s.clicks,1);});
test('large queue processes 1000 entries without the previous 100 limit',async()=>{const s=await setup(1000);s.state='complete';for(let i=0;i<1000;i++)await s.tick();assert.equal(s.clicks,1000);assert.equal(s.ctx.__snClicker,null);});
test('unavailable button skips instead of clicking',async()=>{const s=await setup(2);s.button.isConnected=false;s.state='complete';await s.tick();assert.equal(s.clicks,1);assert.equal(s.ctx.__snClicker,null);});
test('resumes pending ID, skips completed and never retries twice',async()=>{
 const s=await setup(2,{keys:['1_0','1_1'],index:1,retried:['1_1'],results:['1_0: downloaded']});
 assert.equal(s.clicks,1);assert(s.operations.includes('trackPrepare'));
 await s.tick(60000);assert(!s.operations.includes('queueReload'));assert.equal(s.ctx.__snClicker,null);
});

test('downloaded tracks are skipped without playback or polling',async()=>{const s=await setup(3,null,true);assert.equal(s.clicks,0);assert(!s.operations.includes('trackPoll'));assert.equal(s.ctx.__snClicker,null);});

test('source error stops polling and further tracks without reload loops',async()=>{
 const s=await setup(3);s.ctx.document.body.innerText='Что-то пошло не так\nПопробуйте обновить страницу';
 await s.tick();assert.equal(s.clicks,1);assert.equal(s.ctx.__snClicker,null);
 assert(s.operations.includes('trackCancel'));assert(s.operations.includes('queueStop'));assert(!s.operations.includes('queueReload'));
});
test('HTTP 500 page stops a resumed queue',async()=>{
 const s=await setup(3);s.ctx.document.title='Ошибка 500';await s.tick();assert.equal(s.ctx.__snClicker,null);assert.equal(s.clicks,1);
});
