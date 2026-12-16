const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const [base,url]=process.argv.slice(2);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
 try{
 const tv=await browser.newPage({viewport:{width:1280,height:720}});
 const phone=await browser.newPage({viewport:{width:370,height:780}});
 const errors=[];
 for(const p of [tv,phone]){p.setDefaultTimeout(12500);p.on("pageerror",e=>errors.push(e.message))}
 await tv.goto(base+"/tv");
 await tv.locator("#qr").waitFor();
 await tv.waitForFunction(()=>document.querySelector("#qr").naturalWidth>0);
 const code=(await tv.locator("#digits").innerText()).replace(/\s/g,"");
 assert.match(code,/^\d{6}$/);
 if(process.env.TV_SCREEN_DIR)await tv.screenshot({path:process.env.TV_SCREEN_DIR+"/pair.png"});
 await phone.goto(base+"/static/tv.css");
 await phone.evaluate(async({code,url})=>{
  document.body.innerHTML='<link rel="stylesheet" href="/static/styles.css">';
  const api=await import("/static/app/api.js");
  await api.login("tvbrowser@example.com","password-tvbrowser");
  const media=new Audio(url);
  const {showTV}=await import("/static/app/tvremote.js");
  showTV({element:()=>media,queue:[{url},{url}],position:0},code);
 },{code,url});
 await phone.getByText("Подключить",{exact:true}).click();
 await tv.locator("#accept").waitFor();
 assert.equal(await tv.locator("#digits").textContent(),await phone.locator(".tv-challenge").textContent());
 await tv.keyboard.press("Enter");
 await phone.getByText("Вся очередь · 2").click();
 await tv.waitForFunction(()=>document.querySelector("#player").currentTime>0);
 await tv.locator("#lyrics .current").getByText("Вторая строка").waitFor();
 if(process.env.TV_SCREEN_DIR)await tv.screenshot({path:process.env.TV_SCREEN_DIR+"/lyrics.png"});
 await phone.getByRole("button",{name:"Пауза",exact:true}).click();
 await tv.waitForFunction(()=>document.querySelector("#player").paused);
 await phone.getByRole("button",{name:"Следующий",exact:true}).click();
 await tv.getByText("Трек 2 из 2").waitFor();
 await phone.getByText("Отключить телевизор").click();
 await tv.getByText("Подключение завершено").waitFor();
 assert.deepEqual(errors,[]);
 console.log("PASS TV + phone: code, challenge, playlist, MP3, timed lyrics, pause, next, disconnect");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
