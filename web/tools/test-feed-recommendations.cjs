const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../static');
const sample = { id: 101, author: {id: 7, username: 'qa_author', first_name: 'Автор', last_name: 'проверки', avatar_url: null}, text: 'Запись для рекомендаций #походы', photos: [], tracks: [], videos: [], documents: [], routes: [], poll: null, audience: 'everyone', bookmarked: false, likes_count: 0, comments_count: 0, my_reaction: null, reactions: {}, created_at: '2026-12-10T10:00:00Z', recommendation_reason: 'По вашим интересам', recommendation_factors:['learned_up'] };
let rejectHide = true;
let prefs={topics:['спорт'],hidden_topics:['реклама'],hidden_words:['скидка'],hidden_authors:[10]};
const calls = [];
const server = http.createServer(async(req, res) => {
  const p = new URL(req.url, 'http://localhost').pathname;
  if (p.startsWith('/api/v1/')) {
    res.setHeader('Content-Type', 'application/json'); calls.push(req.method + ' ' + p);
    if (p.endsWith('/recommendation-hide') && req.method === 'PUT' && rejectHide) { rejectHide = false; res.statusCode = 503; return res.end(JSON.stringify({error:{code:'qa_unavailable', message:'Сервис временно недоступен'}})); }
    if (p === '/api/v1/feed/recommendations/reset' && req.method === 'POST') {
      let body=''; for await (const chunk of req) body+=chunk;
      if (JSON.parse(body).confirm !== true) { res.statusCode = 400; return res.end('{}'); }
      prefs={...prefs,topics:[],reduced_topics:[]};
      return res.end(JSON.stringify({reset:true}));
    }
    if (p === '/api/v1/feed/preferences') {
      if(req.method==='PUT'){let body='';for await(const chunk of req)body+=chunk;prefs=JSON.parse(body);}
      return res.end(JSON.stringify(prefs));
    }
    if (p === '/api/v1/feed') return res.end(JSON.stringify({items:prefs.hidden_authors.includes(7)?[]:[sample],next_cursor:null}));
    if (p.endsWith('/view')) { res.statusCode = 204; return res.end(); }
    return res.end(JSON.stringify({items:[],next_cursor:null,hidden:req.method==='PUT'}));
  }
  if (p === '/') {res.setHeader('Content-Type','text/html'); return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/social-polish.css"><div id="root"></div><script type="module">import{h,render}from'/vendor/preact/index.js';import{PostList}from'/app/posts.js';import{setMe}from'/app/session.js';setMe({id:42,username:'qa'});render(h(PostList,{path:'/feed?mode=recommendations',empty:'Нет записей'}),document.getElementById('root'));</script>`);}
  const file = path.resolve(root, '.' + p);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file)) {res.statusCode=404;return res.end();}
  res.setHeader('Content-Type',p.endsWith('.css')?'text/css':p.endsWith('.js')?'text/javascript':'application/octet-stream'); fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const browser = await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  try {
    const page=await browser.newPage({viewport:{width:390,height:850}}); const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.getByText('По вашим интересам',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Не интересно',exact:true}).click();
    await page.waitForFunction(()=>document.body.textContent.includes('Сервис временно недоступен'));
    assert.equal(await page.locator('article.post').count(),1,'Failed hide removed post');
    await page.getByRole('button',{name:'Не интересно',exact:true}).click();
    await page.getByRole('status').waitFor(); assert.equal(await page.locator('article.post').count(),0);
    await page.getByRole('button',{name:'Отменить',exact:true}).click();
    await page.getByText('Запись для рекомендаций #походы',{exact:true}).waitFor();
    assert.equal(await page.locator('article.post').count(),1);
    assert.equal(calls.filter(x=>x==='PUT /api/v1/posts/101/recommendation-hide').length,2);
    assert.equal(calls.filter(x=>x==='DELETE /api/v1/posts/101/recommendation-hide').length,1);
    await page.getByRole('button',{name:'Почему я это вижу?'}).click();
    const modal=page.getByRole('dialog');
    await modal.getByText(/Модель подняла запись/).waitFor();
    await modal.getByText('Интересует #походы').click();
    await modal.getByText('Скрыть тему #походы').click();
    await modal.getByText('Скрыть автора @qa_author').click();
    await modal.getByText('Сохранить настройки').click();
    await page.getByText('Нет записей').waitFor();
    assert.deepEqual(prefs,{topics:['спорт'],hidden_topics:['реклама','походы'],hidden_words:['скидка'],hidden_authors:[10,7]});
    // A newer server enables the fourth slider position and explicit reset.
    prefs={topics:['спорт'],reduced_topics:['музыка'],hidden_topics:['реклама'],hidden_words:['скидка'],hidden_authors:[10]};
    await page.reload();
    const why = page.getByRole('button',{name:'Почему я это вижу?'});
    await why.click();
    const slider = modal.getByRole('slider',{name:'#спорт', exact:true});
    await slider.press('ArrowLeft');
    await slider.press('ArrowLeft');
    assert.equal(await slider.getAttribute('aria-valuetext'),'Реже');
    await modal.getByText('Сохранить настройки').click();
    await modal.waitFor({state:'hidden'});
    assert.deepEqual(prefs.reduced_topics,['музыка','спорт']);
    assert.deepEqual(prefs.topics,[]);
    await why.click();
    const reset = modal.getByRole('button',{name:'Сбросить рекомендации'});
    await reset.click();
    await modal.getByRole('button',{name:'Отмена',exact:true}).click();
    assert.ok(!calls.includes('POST /api/v1/feed/recommendations/reset'));
    await reset.click();
    await modal.getByRole('button',{name:'Сбросить',exact:true}).click();
    await modal.waitFor({state:'hidden'});
    assert.equal(calls.filter(x=>x==='POST /api/v1/feed/recommendations/reset').length,1);
    assert.deepEqual(prefs,{topics:[],reduced_topics:[],hidden_topics:['реклама'],hidden_words:['скидка'],hidden_authors:[10]});
    assert.deepEqual(errors,[]);
    console.log('PASS recommendations: reason, interests, author and topic settings, failed hide keeps post, persisted hide, undo, no duplicate posts. Local fixtures only.');
  } finally {await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1;});
