// Isolated browser, no SocialNet account or server write needed.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:43483';
const root = new URL('/static/games/',base);
(async()=>{
 const browser = await chromium.launch({executablePath:process.env.CHROME_PATH||undefined});
 try {
  const ctx = await browser.newContext({viewport:{width:1366,height:850},hasTouch:true});
  const page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.setDefaultTimeout(8500);
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sn-arcade-save-fleet')).current);
  const click=s=>page.locator(s).click();
  const cell=i=>page.locator('#target .cell').nth(i);
  const active=()=>page.waitForFunction(()=>document.querySelector('#target button:not(:disabled)'));
  const choose=k=>click('[data-kind="'+k+'"]');
  await page.goto(new URL('index.html',root).href);
  await page.locator('.game-card.fleet').waitFor();
  assert.equal(await page.locator('.game-card').count(),6);
  await click('.game-card.fleet .primary');
  await active();
  await page.waitForFunction(()=>document.querySelector('#offline').textContent.length>0);
  await click('#download');
  await page.waitForFunction(()=>document.querySelector('#offline').textContent==='Доступно без интернета');
  await ctx.setOffline(true);
  await page.reload();
  await active();
  await click('#help');await click('#rules .accent');
  await click('#sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'true');
  await click('#sound');
  assert.equal(await page.getAttribute('#sound','aria-pressed'),'false');
  const before=await saved();
  await click('#edit');await click('#mix');await click('#dock [data-close]');
  assert.deepEqual((await saved()).fleets,before.fleets);
  await click('#edit');await click('#mix');await click('#accept');
  assert.notDeepEqual((await saved()).fleets,before.fleets);
  const layout=(await saved()).fleets[0];
  await click('#shuffle');assert.notDeepEqual((await saved()).fleets[0],layout);
  await choose('mark');await cell(23).click();
  assert.equal((await saved()).orders.length,0);
  await page.reload();await active();assert.equal(await page.locator('.flag').count(),1);
  await choose('sonar');await cell(9).click();await active();
  assert.equal(await page.locator('#sonar').textContent(),'1');
  assert.equal(await page.locator('#target .ping').count(),1);
  const enemyTurn=(await saved()).orders[1][1];
  assert.ok(await page.locator('#own .cell').nth(enemyTurn).evaluate(c=>getComputedStyle(c,'::after').content!=='none'));
  await choose('salvo');await click('#rotate');await cell(0).click();
  await active();assert.equal((await saved()).orders.length,4);
  assert.equal(await page.locator('#target .hit,#target .miss').count(),3);
  await click('#journal');assert.equal(await page.locator('#events li').count(),4);
  await click('#history [data-close]');
  console.log('PASS offline, resume, AI, sonar, vertical salvo, log');
  for(const [width,height] of [[1440,900],[850,900],[390,844],[320,640]]){
   await page.setViewportSize({width,height});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   if(width<760){
    await click('#show-own');assert.ok(await page.isVisible('#own'));assert.ok(!await page.isVisible('#target'));
    await click('#show-target');
   }
  }
  await click('#new');await click('input[value=duel]');await click('#start .accent');
  await page.keyboard.press('Escape');assert.ok(await page.isVisible('#curtain'));
  assert.ok(!await page.isVisible('#target'));
  await click('#ready');await choose('mark');await cell(20).tap();
  await choose('fire');await cell(6).tap();await click('#pass');
  await page.reload();await page.locator('#curtain[open]').waitFor();await click('#ready');
  assert.equal((await saved()).orders.length,1);
  assert.equal(await page.locator('#target .flag').count(),0);
  await cell(45).tap();await click('#pass');await click('#ready');
  assert.equal(await page.locator('#target .flag').count(),1);
  console.log('PASS desktop and mobile layout, duel privacy and touch');
  await click('#new');await click('input[value=cadet]');await click('#start .accent');await active();
  const g=await saved();
  const winTargets=g.fleets[1].flat();
  const misses=Array.from({length:64},(_,i)=>i).filter(i=>!g.fleets[0].flat().includes(i));
  g.orders=winTargets.slice(0,-1).flatMap((t,i)=>[['fire',t,false],['fire',misses[i],false]]);
  await page.evaluate(data=>{const k='sn-arcade-save-fleet';const old=JSON.parse(localStorage.getItem(k));old.current=data;localStorage.setItem(k,JSON.stringify(old))},g);
  await page.reload();await active();
  await cell(winTargets.at(-1)).click();
  await page.locator('#result[open]').waitFor();assert.equal(await page.locator('#result-title').textContent(),'Победа!');
  await click('#rematch');assert.equal((await saved()).orders.length,0);
  await click('#new');await click('input[value=patrol]');await click('#start .accent');
  for(let level=0;level<6;level++){
    const mission=await saved();
    assert.equal(mission.mode,'patrol');assert.equal(mission.level,level);
    const targets=mission.fleets[1].flat();
    const water=Array.from({length:64},(_,i)=>i).filter(i=>!mission.fleets[0].flat().includes(i));
    mission.orders=targets.slice(0,-1).flatMap((i,k)=>[['fire',i,false],['fire',water[k],false]]);
    await page.evaluate(data=>{
      const key='sn-arcade-save-fleet';
      const v=JSON.parse(localStorage.getItem(key));v.current=data;
      localStorage.setItem(key,JSON.stringify(v))
    },mission);
    await page.reload();await active();
    await cell(targets.at(-1)).tap();await page.locator('#result[open]').waitFor();
    if(level!==5)await click('#rematch');
  }
  assert.equal(await page.locator('#result-title').textContent(),'Маршрут пройден!');
  await click('#result [data-close].link');
  console.log('PASS placement, campaign transitions, six final shots');
  const audio=await page.evaluate(async()=>{
    const samples=[];
    const original=window.AudioContext;
    let ctx;
    try{
      window.AudioContext=class extends OfflineAudioContext{
        constructor(){super(1,32000,16000);ctx=this}
      };
      for(const cue of ['ready','mark','shuffle','sonar','fire','salvo','splash','hit','sunk','won','lost']){
        const mod=await import('./sound.mjs?check='+cue);
        mod.enableSound(true);
        mod.play(cue);
        const buffer=await ctx.startRendering();
        const signal=buffer.getChannelData(0);
        const peak=signal.reduce((p,x)=>Math.max(p,Math.abs(x)),0);
        if(!Number.isFinite(peak) || peak<.002 || peak>=1)throw new Error(cue+' peak '+peak);
        samples.push(cue);
      }
    }finally{window.AudioContext=original}
    return samples;
  });
  assert.equal(audio.length,11);console.log('PASS offline audio rendering, peaks',audio.length);
  await click('.back');await click('#saved');
  await page.waitForFunction(()=>document.querySelectorAll(".game-card").length===1);
  assert.equal(await page.locator('.game-card').count(),1);
  assert.deepEqual(errors,[]);
  console.log('PASS win, rematch, offline catalog, no page errors');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
