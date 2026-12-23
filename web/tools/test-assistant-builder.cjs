// Run after building web/static/app. The API is local to this browser context.
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const root = path.resolve(__dirname, "../static");
const project = {title:"Цвета",type:"pairs",items:["Лайм","Небо","Море"]};
const reply = process.env.BUILDER_MODEL_REPLY
  ? JSON.parse(fs.readFileSync(process.env.BUILDER_MODEL_REPLY,"utf8")).choices[0].message.content
  : JSON.stringify(project);

(async function(){
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || "/usr/bin/chromium"});
 try {
  const context = await browser.newContext({viewport:{width:360,height:780}});
  context.setDefaultTimeout(6000);
  let answer="{}", posts=[], errors=[], requests=0, available=true;
  context.on("page",page=>page.on("pageerror",error=>errors.push(error.message)));
  await context.route("**/*",async route=>{
   const request = route.request(), url = new URL(request.url()), p = url.pathname;
   if(url.origin!=="http://localhost")return route.abort();
   if(p==="/")return route.fulfill({contentType:"text/html", body:
    '<!doctype html><meta charset="utf-8"><div id="app"></div><script type="module">'+
    'import {h,render} from "/vendor/preact/index.js";import {HostedCreate} from "/app/hostedapps.js";'+
    'render(h(HostedCreate,{onCreated:id=>{window.created=id},onCancel:()=>{}}),document.querySelector("#app"))</script>'});
   if(p==="/api/v1/ai/status")return route.fulfill({json:{text:available}});
   if(p==="/api/v1/ai/generate"){
    requests++;
    assert.equal(request.postDataJSON().kind,"chat");
    return route.fulfill({json:{text:answer}});
   }
   if(p==="/api/v1/app-directory/hosted"){
    posts.push(request.postDataJSON());
    return route.fulfill({json:{id:posts.length}});
   }
   const target = path.resolve(root,"."+p);
   if(/^\/(app|vendor)\/.*\.js$/.test(p) && target.startsWith(root+path.sep) && fs.existsSync(target))
    return route.fulfill({path:target, contentType:"text/javascript"});
   return route.fulfill({status:404,body:""});
  });
  const page=await context.newPage();
  await page.goto("http://localhost/");
  const button=name=>page.getByRole("button",{name,exact:true});
  const save=button("Создать черновик"), generate=button("Собрать по описанию");
  await button("Создать с ИИ").click();
  const prompt=page.getByLabel("Описание проекта");
  await prompt.fill("Игра на память с названиями фруктов");
  for(const bad of ["not JSON",JSON.stringify({...project,items:["Один","ОДИН","Три"]}),
   JSON.stringify({...project,title:"<img>" }),JSON.stringify({...project,type:"list"})]){
   answer=bad;
   await generate.click();
   await page.getByRole("alert").waitFor();
   assert(await save.isDisabled());
   assert.equal(posts.length,0);
   await prompt.fill((await prompt.inputValue())+" ");
  }
  console.log("Invalid replies rejected, no draft created");
  answer=reply;
  await generate.click();
  await page.locator("form h3").waitFor();
  const count=await page.locator("ol li").count();
  assert(count>=3);
  assert.equal(posts.length,0);
  const item=page.getByLabel("Карточка 1",{exact:true});
  await item.fill(await page.getByLabel("Карточка 2",{exact:true}).inputValue());
  assert(await save.isDisabled());
  await item.fill("Карамбола");
  await page.getByLabel("Название",{exact:true}).fill("Найти пару");
  await save.click();
  await page.waitForFunction(()=>window.created===1);
  assert.equal(posts[0].kind,"game");
  assert.match(posts[0].hosted_code.js,/Карамбола/);
  assert.equal(posts[0].name,"Найти пару");
  assert.equal(posts[0].category,"Головоломки");
  await button("Шаблон или файлы").click();
  await save.click();
  await page.waitForFunction(()=>window.created===2);
  assert.equal(posts[1].kind,"miniapp");
  assert.equal(posts[1].name,"Калькулятор");
  console.log("Reviewed title saved and existing templates still work");

  const demo=await context.newPage();
  async function run(code) {
   const data=Buffer.from(code.js).toString("base64");
   await demo.setContent('<!doctype html><meta charset="utf-8"><style>'+code.css+'</style>'+code.html+
      '<script src="data:text/javascript;base64,'+data+'"></script>');
   assert.deepEqual(errors,[]);
   await demo.locator("#reset").waitFor();
   assert.equal(await demo.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const make=plan=>page.evaluate(async input=>{
   const {generateDraft}=await import("/app/assistant-builder.js");
   return generateDraft(JSON.stringify(input));
  },plan);
  await run(posts[0].hosted_code);
  assert.equal(await demo.locator("h1").textContent(),"Найти пару");
  const status=demo.locator("output"), reset=demo.locator("#reset");
  // Read each card by clicking. Timers are advanced only in this test page.
  await demo.clock.install();
  const seen=new Map(), cards=demo.locator("article button");
  assert.equal(await cards.count(),2*count);
  for(let i=0;i<2*count;i++){
   const card=cards.nth(i);
   await card.click();
   const value=await card.textContent();
   assert.notEqual(value,"?");
   if(!seen.has(value))seen.set(value,[]);
   seen.get(value).push(i);
   if(i%2===1)await demo.clock.fastForward(1000);
  }
  assert.equal(seen.size,count);
  for(const pair of seen.values()){
   assert.equal(pair.length,2);
   for(const i of pair)if(await cards.nth(i).isEnabled())await cards.nth(i).click();
  }
  assert.match(await status.textContent(),/^Победа/);
  await reset.click();
  assert.match(await status.textContent(),/Пар 0 .*Ходов 0$/);
  console.log("Memory game finished and reset with",count,"pairs");

  const list=await make({title:"Собраться",type:"list",items:["Вода","Карта","Фонарик"],js:"alert(1)"});
  assert.equal(list.kind,"miniapp");
  assert.doesNotMatch(list.code.js,/alert\(1\)/);
  await run(list.code);
  for(const box of await demo.getByRole("checkbox").all())await box.check();
  assert.match(await status.textContent(),/Все дела выполнены/);
  await reset.click();
  assert.equal(await demo.locator("input:checked").count(),0);
  console.log("Checklist completed and reset");

  const quiz=await make({title:"Счёт",type:"quiz",items:["1+1|2|0|3","2+2|4|6|2","3+3|6|3|9"]});
  await run(quiz.code);
  for(let i=0;i<3;i++){
   const value=Number((await demo.locator("h2").textContent())[0])*2;
   await demo.getByRole("button",{name:String(value),exact:true}).click();
   await demo.getByRole("button",{name:i===2?"Итог":"Дальше"}).click();
  }
  assert.equal(await status.textContent(),"Верно 3 из 3");
  await reset.click();
  assert.equal(await status.textContent(),"Вопрос 1 из 3");
  console.log("Quiz completed and reset");
  const study=await make({title:"Словарь",type:"learn",items:["Cat|Кот","Red|Красный","Sky|Небо"]});
  assert.equal(study.kind,"miniapp");
  await run(study.code);
  const flip=demo.getByRole('button',{name:'Показать ответ'});
  await flip.click();
  await demo.getByRole('button',{name:'Повторить позже'}).click();
  for(let i=0;i<3;i++){
    await flip.click();
    await demo.getByRole('button',{name:'Знаю'}).click();
  }
  assert.equal(await status.textContent(),'Выучено 3 из 3');
  await reset.click();
  assert.equal(await status.textContent(),'Выучено 0 из 3');
  await assert.rejects(make({title:'Словарь',type:'learn',items:['Cat|Кот','cat|Кошка','Dog|Пёс']}));
  console.log('Study cards, repeat, restart and duplicate checks passed');
  const priorRequests=requests;
  available=false;
  await page.reload();
  await button("Создать с ИИ").click();
  await prompt.fill("Викторина о животных");
  assert(await generate.isDisabled());
  await button("Открыть пример «Мир животных» без ИИ").click();
  const correct=page.getByLabel("Верный ответ",{exact:true}).first();
  await correct.fill("Акула");
  assert(await save.isDisabled());
  await correct.fill("Дельфин");
  await save.click();
  await page.waitForFunction(()=>window.created===3);
  assert.equal(posts[2].kind,"game");
  assert.equal(requests,priorRequests);
  assert.equal(posts.length,3);
  console.log("Example without AI saved after manual correction");
  await page.reload();await button('Создать с ИИ').click();
  const input=page.getByLabel('Открыть план из файла JSON');
  const file=items=>({name:'Mango.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({title:'Команда',type:'list',items,js:'alert(42)'}))});
  await input.setInputFiles(file(['Проект','Изменения','<img>']));
  await page.getByRole('alert').waitFor();
  assert(await save.isDisabled());
  await input.setInputFiles(file(['Проект','Изменения','Отчёт']));
  await button('Ниже · 1').click();await button('Добавить элемент').click();
  assert(await save.isDisabled());
  await page.getByLabel('Пункт 4',{exact:true}).fill('Презентация');
  await button('Удалить · 3').click();
  const [download]=await Promise.all([page.waitForEvent('download'),button('Скачать план JSON').click()]);
  const data=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.deepEqual(data,{type:'list',title:'Команда',items:['Изменения','Проект','Презентация']});
  assert.equal(requests,priorRequests);assert.equal(posts.length,3);
  console.log('Local JSON import, review, reorder and export without posting passed');
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
