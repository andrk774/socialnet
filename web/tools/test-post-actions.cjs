// Run against the emitted modules. No real accounts or clipboard writes.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../static');
const post={id:49,author:{id:7,username:'writer',first_name:'Алексей',last_name:'Орлов'},
  text:'Декабрь в горах',photos:[],tracks:[],videos:[],documents:[],routes:[],poll:null,
  audience:'everyone',bookmarked:false,likes_count:569,comments_count:1,shares_count:46,
  my_reaction:null,reactions:{like:569},created_at:'2026-12-03T22:20:00Z'};
const css=fs.readFileSync(path.join(root,'index.html'),'utf8').split('\n')
  .filter(line=>line.includes('rel="stylesheet"')).join('\n');
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
  ${css}<main class="feed-page" id="root"></main>
  <script type="module">
    import {h,render} from '/static/vendor/preact/index.js';
    import {PostView} from '/static/app/posts.js';
    import {setMe} from '/static/app/session.js';
    setMe({id:42,username:"viewer"});
    const item=${JSON.stringify(post)};
    if (location.search.includes("long")) {
      item.likes_count=123456789;item.comments_count=12345;item.shares_count=1234;
    }
    if(location.search.includes("wall")) document.getElementById("root").className="";
    render(h(PostView,{initial:item}),document.getElementById("root"));
  </script>`;
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try {
    const page=await browser.newPage({timezoneId:'Europe/Moscow'});
    const errors=[];
    let requests=0, liked=false, saved=false;
    const loadPost=()=>({...post, my_reaction:liked?'like':null, bookmarked:saved,
      likes_count:post.likes_count+Number(liked), reactions:{like:post.likes_count+Number(liked)}});
    page.setDefaultTimeout(4500);
    page.on('pageerror',e=>errors.push(e.stack));
    await page.route('**/*',async route=>{
      const r=route.request(), url=new URL(r.url()), p=url.pathname;
      if(url.origin!=='http://localhost')return route.abort();
      if(p==='/')return route.fulfill({body:html.replace(JSON.stringify(post),JSON.stringify(loadPost())),contentType:'text/html'});
      if(p.startsWith('/static/')){
        const file=path.resolve(root,p.slice(8));
        if(file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
        return route.fulfill({status:404});
      }
      if(p==='/api/v1/posts/49/reactions'){
        if(r.method()==='GET')return route.fulfill({json:{items:[],next_cursor:null}});
        liked=r.method()==='POST';
        return route.fulfill({json:{likes_count:loadPost().likes_count}});
      }
      if(p==='/api/v1/posts/49')return route.fulfill({json:loadPost()});
      if(p==='/api/v1/bookmarks/post/49'){
        saved=r.method()==='PUT';
        return route.fulfill({json:{}});
      }
      if(p==='/api/v1/posts/49/share'){
        assert.equal(r.method(),'PUT'); requests++;
        return route.fulfill({json:{shares_count:47}});
      }
      return route.fulfill({json:{items:[],next_cursor:null}});
    });
    await page.addInitScript(()=>{
      window.events=[];
      document.addEventListener('animationstart',event=>{
        if(event.target.matches('.action-mark'))window.events.push(event.animationName);
      });
      localStorage.setItem("sn-locale",location.search.includes('en')?"en":"ru");
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{
        if(window.rejectCopy)throw new Error('cancelled');window.copiedURL=url;
      }}});
    });
    for(const [width,query,scheme] of [[320,'','light'],[390,'','light'],[360,'en','dark'],[320,'long','light'],[768,'wall','light']]) {
      await page.setViewportSize({width,height:720});
      await page.emulateMedia({colorScheme:scheme});
      await page.goto('http://localhost/?'+query);
      const row=page.locator('.post-actions');
      await row.waitFor();
      const expected=query==='long'?['123M','12K','1234']:['569','1','46'];
      const parts=row.locator('.reaction-count,.post-comment-action,.post-share-action,.post-footer-time');
      assert.deepEqual(await parts.allInnerTexts(),[...expected,query==='en'?'Dec 4':'4 дек']);
      const bounds=await parts.evaluateAll(nodes=>nodes.map(n=>{
        const r=n.getBoundingClientRect();return [r.x,r.right,r.y+r.height/2];
      }));
      const end=(await row.boundingBox());
      assert.ok(Math.abs(bounds[3][1]-end.x-end.width)<1 && bounds[3][1]<=width,JSON.stringify(bounds));
      for(let i=1;i<bounds.length;i++){
        assert.ok(bounds[i][0]>=bounds[i-1][1] && Math.abs(bounds[i][2]-bounds[0][2])<2,JSON.stringify(bounds));
      }
      if(process.env.POST_SHOTS)await page.locator('article.post').screenshot({path:path.join(process.env.POST_SHOTS,width+query+'.png')});
    }
    const heart=page.locator('.post-actions .react-wrap > button[aria-pressed]');
    const bookmark=page.locator('.post-bookmark');
    const marks=[[heart,'sn-heartbeat'],[bookmark,'sn-bookmark']];
    await page.emulateMedia({reducedMotion:'no-preference'});
    for(const [button,name] of marks) {
      await button.click();
      await page.waitForFunction(n=>window.events.includes(n),name);
      assert.equal(await button.getAttribute('aria-pressed'),'true');
    }
    assert.deepEqual(await page.evaluate(()=>window.events),['sn-heartbeat','sn-bookmark']);
    await page.reload();
    for(const [button] of marks){
      await button.waitFor();
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      assert.equal(await button.locator('svg').evaluate(e=>getComputedStyle(e).animationName),'none');
      await button.click();
      await button.locator('svg:not(.mark-on)').waitFor();
      assert.equal(await button.getAttribute('aria-pressed'),'false');
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    for(const [button] of marks){
      await button.click();
      const active=button.locator('svg.mark-on');
      await active.waitFor();
      assert.equal(await active.evaluate(e=>getComputedStyle(e).animationName),'none');
      await button.click();
      await button.locator('svg:not(.mark-on)').waitFor();
    }
    console.log('PASS heart and bookmark: new actions, reload, removal, reduced motion');
    await page.emulateMedia({reducedMotion:'no-preference'});
    for(const [revision,heartChoice,bookmarkChoice] of [[1,'bubbles','spark'],[2,'glow','off']]){
      await page.evaluate(async ({revision,heart,bookmark})=>{
        const {applyAnimations,setMe,me}=await import('/static/app/session.js');
        applyAnimations(42,{revision,heart,bookmark,cursor_trail:false});
        applyAnimations(42,{revision:revision-1,heart:'classic',bookmark:'classic'});
        applyAnimations(43,{revision:revision+4,heart:'classic',bookmark:'classic'});
        setMe({id:me().id,username:'viewer'});
        window.events=[];
      },{revision,heart:heartChoice,bookmark:bookmarkChoice});
      for(const [btn,effect] of [[heart,heartChoice],[bookmark,bookmarkChoice]]){
        await btn.click();
        const active=btn.locator('svg.mark-on[data-effect="'+effect+'"]');
        await active.waitFor();
        if(effect==='bubbles')assert.equal(await active.locator('.mark-bubble').count(),7);
        if(effect==='spark')assert.equal(await active.locator('.mark-sparks').count(),1);
        if(effect==='off')assert.equal(await active.evaluate(e=>getComputedStyle(e).animationName),'none');
        if(effect!=='off')await btn.locator('svg.mark-on:not(.mark-enter)').waitFor();
        await btn.click();
        await btn.locator('svg:not(.mark-on)').waitFor();
      }
      assert.deepEqual(await page.evaluate(()=>window.events),revision===1?['sn-pop','sn-pop']:['sn-glow']);
    }
    console.log('PASS post effects, stale update, account isolation, profile refresh and cleanup');
    const share=page.getByRole('button',{name:'Поделиться',exact:true});
    await share.click();
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    assert.equal(requests,0);
    await share.click();
    await page.evaluate(()=>window.rejectCopy=true);
    await page.getByRole('button',{name:'Копировать ссылку'}).click();
    await page.getByText(/вручную/).waitFor();
    assert.equal(requests,0);
    await page.evaluate(()=>window.rejectCopy=false);
    await page.getByRole('button',{name:'Копировать ссылку'}).click();
    await page.locator('.post-share-action span',{hasText:'47'}).waitFor();
    assert.equal(requests,1);
    assert.equal(await page.evaluate(()=>window.copiedURL),'http://localhost/p/49');
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.getByRole('button',{name:'Действия записи'}).click();
    await page.getByRole('button',{name:'Пожаловаться'}).waitFor();
    await page.getByRole('button',{name:'Выбрать реакцию'}).click();
    await page.getByRole('menuitem',{name:'Люблю'}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS post action row: local API, ru/en, timezone, widths, large counts, cancel, failed and successful copy, menu and picker');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
