// No external services: exercise Preact, real windows and COOP with intercepted origins.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../static');
const base = 'https://social.mangoecosystem.ru', cloud = 'https://cloud.mangoecosystem.ru';
const link = cloud + '/s/' + 'abc-_123'.repeat(4);
const button = (page, name) => page.getByRole('button', {name, exact:true});
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || undefined});
  try {
    const ctx = await browser.newContext({viewport:{width:390,height:844}, serviceWorkers:'block'});
    const errors = [], writes = [];
    let coop = true;
    await ctx.route('**/*', route => {
      const req = route.request(), {origin,pathname} = new URL(req.url());
      if (req.method() !== 'GET') writes.push(req.method() + ' ' + pathname);
      if (origin === cloud) return route.fulfill({contentType:'text/html', body:'<p>Picker</p>'});
      if (origin !== base) return route.abort();
      if (pathname === '/fixture') return route.fulfill({
        headers:coop ? {'Cross-Origin-Opener-Policy':'same-origin'} : {},
        contentType:'text/html', body:'<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="mount"></div>'
      });
      if (pathname.startsWith('/api/v1/')) return route.fulfill({json:pathname.endsWith('/auth/providers')
        ? {services:[{id:'cloudbox',url:cloud}]} : {items:[]}});
      const file = path.resolve(root,'.'+pathname.slice('/static'.length));
      if (!pathname.startsWith('/static/') || !file.startsWith(root+path.sep) || !fs.existsSync(file)) return route.abort();
      return route.fulfill({path:file});
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e=>errors.push(e.message));
    async function mount() {
      await page.goto(base+'/fixture');
      await page.evaluate(async () => {
        const {h,render} = await import('/static/vendor/preact/index.js');
        const {setMe} = await import('/static/app/session.js');
        setMe({id:2,first_name:'Тест',username:'sender'});
        const {ChatPage} = await import('/static/app/messages.js');
        window.chat = id => render(h(ChatPage,{id,key:id}),document.getElementById('mount'));
        window.chat(7);
      });
    }
    async function dialog() {
      await button(page,'Прикрепить').click();
      await page.locator('.chat-attachment-option').filter({hasText:'CloudBox'}).click();
    }
    async function choose() {
      await dialog();
      const popup = ctx.waitForEvent('page',{timeout:5000});
      await button(page,'Выбрать файл или папку').click();
      const picker = await popup;
      await picker.waitForLoadState();
      assert.ok(picker.url().startsWith(cloud+'/?chat=1#/chat-share/socialnet/'));
      const nonce = picker.url().split('/').pop();
      assert.match(nonce,/^[a-f0-9]{32}$/);
      return {picker, payload:{type:'mango.cloudbox.share.v1', nonce, url:link}};
    }
    const draft = page.locator('textarea[aria-label="Сообщение"]');
    await mount();
    await draft.fill('Текст сообщения');
    const {picker, payload} = await choose();
    assert.equal(await picker.evaluate(()=>!!window.opener),false);
    await picker.goto(base+'/fixture');
    const ack = await picker.evaluate(async data => {
      const channel = new BroadcastChannel('mango.cloudbox.'+data.nonce);
      const response = new Promise(resolve=>{
        channel.onmessage = e=>resolve(e.data);
        setTimeout(()=>resolve(null),2000);
      });
      channel.postMessage({...data, nonce:'bad', url:data.url+'a'});
      for (const suffix of ['?token=x','#password','/path']) channel.postMessage({...data,url:data.url+suffix});
      channel.postMessage({...data,url:data.url.replace('cloud.', 'other.')});
      channel.postMessage(data);
      channel.postMessage(data);
      const value = await response;
      channel.close();
      return value;
    },payload);
    assert.deepEqual(ack,{type:'mango.cloudbox.accept.v1',nonce:payload.nonce});
    assert.equal(await draft.inputValue(),'Текст сообщения\n'+link);
    await picker.close();

    coop = false;
    await mount();
    const first = await choose();
    await page.evaluate(()=>window.chat(8));
    await first.picker.evaluate(data=>window.opener.postMessage(data,'*'),first.payload);
    await first.picker.close();
    assert.equal(await draft.inputValue(),'');
    const second = await choose();
    const direct = await second.picker.evaluate(async data=>{
      const result = new Promise(resolve=>{
        window.onmessage=e=>resolve(e.data);
        setTimeout(()=>resolve(null),2000);
      });
      window.opener.postMessage(data,'https://social.mangoecosystem.ru');
      return result;
    },second.payload);
    assert.deepEqual(direct,{type:'mango.cloudbox.accept.v1',nonce:second.payload.nonce});
    assert.equal(await draft.inputValue(),link);
    await second.picker.close();
    await draft.fill('x'.repeat(4000));
    await dialog();
    const field = page.locator('.cloudbox-picker input');
    await field.fill(link);
    assert.ok(await button(page,'Добавить ссылку в черновик').isDisabled());
    await button(page,'Закрыть окно').click();
    await draft.fill('');
    await dialog();
    await field.fill(link+'?password=test');
    assert.ok(await button(page,'Добавить ссылку в черновик').isDisabled());
    await field.fill(link);
    await button(page,'Добавить ссылку в черновик').click();
    assert.equal(await draft.inputValue(),link);
    await page.evaluate(async link => {
      const {openSpaces} = await import('/static/spaces.js');
      const responses = {
        community:{sid:1}, home:{inbox:[],outbox:[],spaces:[]},
        state:{id:1,title:'Тест',canPost:true,ready:true,topics:[],channels:[{id:2,kind:'chat',name:'Канал',group:'Тест',live:[]}]},
        feed:{posts:[{name:'sender',body:link,created:new Date().toISOString()}]}
      };
      await openSpaces({name:'SocialNet',css:'/static/spaces.css',community:1,valid:()=>true,request:async p=>responses[p.op]});
    },link);
    await page.getByRole('link',{name:'Открыть в CloudBox ↗'}).waitFor();
    const room = page.locator('#community-spaces textarea');
    await room.fill('Канал');
    const opened = ctx.waitForEvent('page',{timeout:5000});
    await button(page,'CloudBox').click();
    const space = await opened;
    await space.waitForLoadState();
    await space.evaluate(data=>window.opener.postMessage({...data,nonce:location.hash.split('/').pop()},'https://social.mangoecosystem.ru'),payload);
    await page.waitForFunction(url=>document.querySelector('#community-spaces > div').shadowRoot.querySelector('textarea').value.endsWith(url),link);
    assert.equal(await room.inputValue(),'Канал\n'+link);
    assert.deepEqual(writes,[]);
    assert.deepEqual(errors,[]);
    console.log('PASS SocialNet CloudBox: isolated return, direct return, nonce, link validation, cancellation, draft limits, manual paste, channels, zero writes.');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
