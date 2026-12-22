const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const root=path.resolve(__dirname,"../static");
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:390,height:840}});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  page.setDefaultTimeout(10000);
  await page.route("**/*",route=>{
   const url=new URL(route.request().url());
   if(url.origin!=="https://fixture.test")return route.abort();
   if(url.pathname==="/")return route.fulfill({contentType:"text/html;charset=utf-8",body:'<main></main>'});
   const file=path.resolve(root,url.pathname.replace(/^\/static\//,""));
   if(file.startsWith(root+path.sep))return route.fulfill({path:file});
   return route.abort();
  });
  await page.goto("https://fixture.test/");
  const result=await page.evaluate(async()=>{
   const {weeklyPlaylist}=await import("/static/app/musicrecommendations.js");
   const {retentionAdvice}=await import("/static/app/studio.js");
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {StoryMaskEditor}=await import("/static/app/storymasks.js");
   const a={id:"a",artist:"A"},b={id:"b",artist:"B"},c={id:"c",artist:"A"},d={id:"d",artist:"C"};
   const mix=()=>weeklyPlaylist([a,b,c,d,b],[a],[],{hidden:["d"],genres:{},subscriptions:["B"]},"w").map(t=>t.id);
   const v={plays:20,measured:20,seconds:[20,20,20,20,20,8,8,8,8,8,8,8,8,8,8]};
   const img=document.createElement("canvas");img.width=180;img.height=120;
   const ctx=img.getContext("2d");ctx.fillStyle="blue";ctx.fillRect(0,0,90,120);ctx.fillStyle="red";ctx.fillRect(90,0,90,120);
   const photo=await new Promise(resolve=>img.toBlob(resolve,"image/png"));
   render(h(StoryMaskEditor,{file:new File([photo],"photo.png",{type:"image/png"}),onReady:f=>window.output=f}),document.querySelector("main"));
   return [mix(),mix(),retentionAdvice(v),retentionAdvice({...v,plays:5})];
  });
  assert.deepEqual(result[0],result[1]);assert.deepEqual(result[0],["b","a","c"]);
  assert.match(result[2],/6-й секунде/);assert.match(result[2],/60 п. п./);assert.match(result[3],/10 зрителей/);
  await page.getByText("Свет, цвет и кадрирование").click();
  await page.getByLabel("Квадрат по центру").check();
  await page.getByLabel("Отразить по горизонтали").check();
  await page.waitForFunction(()=>window.output?.type==="image/jpeg");
  const pixels=await page.evaluate(async()=>{
   const image=await createImageBitmap(window.output);
   const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;
   const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
   return [image.width,image.height,ctx.getImageData(8,8,1,1).data[0]];
  });
  assert.deepEqual(pixels.slice(0,2),[120,120]);assert(pixels[2]>230);
  await page.evaluate(async()=>{
   const {h,render}=await import("/static/vendor/preact/index.js");
   const {StoryCamera}=await import("/static/app/story-camera.js");
   const video=document.createElement("canvas");video.width=320;video.height=240;
   const ctx=video.getContext("2d");
   const paint=()=>{ctx.fillStyle="#223344";ctx.fillRect(0,0,320,240)};
   paint();const stream=video.captureStream(24);window.testStream=stream;
   window.cameraInterval=setInterval(paint,50);
   navigator.mediaDevices.getUserMedia=async({audio})=>{if(audio)throw Error("audio requested");return stream};
   class FixtureWorker{
    postMessage(bitmap){bitmap.close();this.onmessage({data:{x:.5,y:.5,w:.5,angle:.05}})}
    terminate(){}
   }
   window.Worker=FixtureWorker;
   render(h(StoryCamera,{onShot:file=>window.shot=file}),document.querySelector("main"));
  });
  await page.getByText("Камера и маски").click();
  await page.getByLabel("Маска камеры").selectOption("🐱");
  await page.waitForFunction(()=>{
   const canvas=document.querySelector("canvas");
   if(canvas.width!==320)return false;
   return canvas.getContext("2d").getImageData(0,0,320,240).data.some((x,i)=>i%4===0&&x>150)
  });
  await page.getByRole("button",{name:"Категория · Техно"}).click();
  await page.getByRole("button",{name:"Лазер",exact:true}).click();
  assert.equal(await page.getByLabel("Маска камеры").inputValue(),"laser");
  await page.waitForFunction(()=>{
   const pixels=document.querySelector("canvas").getContext("2d").getImageData(0,0,320,240).data;
   return pixels.some((r,i)=>i%4===0&&r>230&&pixels[i+1]<75&&pixels[i+2]<100)
  });
  await page.getByText("Сделать снимок").click();
  await page.waitForFunction(()=>window.shot?.type==="image/jpeg"&&!window.testStream.active);
  await page.evaluate(()=>clearInterval(window.cameraInterval));
  await page.evaluate(async()=>{
   const {MusicEngine}=await import("/static/app/musicengine.js");
   const engine=new MusicEngine();
   const bytes=new ArrayBuffer(44+16000*4*2),view=new DataView(bytes);
   const text=(offset,s)=>Array.from(s).forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
   text(0,"RIFF");view.setUint32(4,bytes.byteLength-8,true);text(8,"WAVEfmt ");
   view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
   view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
   text(36,"data");view.setUint32(40,bytes.byteLength-44,true);
   for(let i=0;i<64000;i++)view.setInt16(44+2*i,12000*Math.sin(2*Math.PI*440*i/16000),true);
   const url=URL.createObjectURL(new Blob([bytes],{type:"audio/wav"}));
   engine.begin({id:"tone",artist:"qa",title:"test",url,duration_sec:4});
   const tap=engine.spectrum();
   const bins=new Uint8Array(tap.analyser.frequencyBinCount);
   window.hasSignal=()=>{tap.analyser.getByteFrequencyData(bins);return Math.max(...bins)>20};
   window.stopAudio=()=>{tap.close();engine.destroy();URL.revokeObjectURL(url)};
  });
  await page.waitForFunction(()=>window.hasSignal());
  await page.evaluate(()=>window.stopAudio());
  assert.deepEqual(errors,[]);
  console.log("PASS weekly playlist, retention advice, exported photo pixels, simulated face landmarks, camera release, live FFT of a synthetic WAV");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
