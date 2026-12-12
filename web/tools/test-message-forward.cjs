const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '../static');
const document = {kind:'document', id:'00000000-0000-4000-8000-000000000001', title:'notes.txt', ext:'txt', size:20, url:'/private/notes.txt'};
const messages = [
  {id:1, body:'Исходное сообщение', attachments:[document, {kind:'photo', id:'photo', url:'/photo.svg', thumb_url:'/photo.svg'}]},
  {id:2, body:'', attachments:[document]},
].map(m => ({...m, kind:'text', conversation_id:7, sender_id:1, created_at:'2026-12-12T10:00:00Z'}));
const conversations = [{id:7, kind:'group', title:'Текущая беседа'}, {id:8, kind:'group', title:'Другая беседа'}];
let requests = [], copies = new Map(), loseResponse = true, releaseSend, listMode = 'normal', releaseList;
const json = (res, data, status = 200) => {res.writeHead(status, {'Content-Type':'application/json'}); res.end(JSON.stringify(data));};
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  if (u.pathname.startsWith('/api/v1/')) {
  if (u.pathname.endsWith('/reactions')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({items:[]}));return;}
  if (u.pathname.endsWith('/important')) {res.setHeader('Content-Type','application/json');res.end(JSON.stringify({message_ids:[]}));return;}
    if (req.method === 'POST' && /\/conversations\/\d+\/messages$/.test(u.pathname)) {
      let body = ''; for await (const chunk of req) body += chunk;
      const data = JSON.parse(body), target = Number(u.pathname.split('/')[4]);
      requests.push({target, ...data});
      if (target === 8) return json(res, {error:{code:'forward_denied', message:'Пересылка в эту беседу недоступна'}}, 403);
      if (!copies.has(data.client_id)) copies.set(data.client_id, {...messages.find(m => m.id === data.forward_message_id), id:100 + copies.size, sender_id:2, conversation_id:target});
      if (loseResponse) {
        loseResponse = false;
        await new Promise(resolve => {releaseSend = resolve;});
        return json(res, {error:{code:'temporary', message:'Ответ потерян. Повторите отправку'}}, 503);
      }
      return json(res, copies.get(data.client_id));
    }
    if (u.pathname === '/api/v1/conversations') {
      if (listMode === 'wait') await new Promise(resolve => {releaseList = resolve;});
      if (listMode === 'error') return json(res, {error:{code:'temporary', message:'Не удалось загрузить беседы'}}, 503);
      return json(res, {items:listMode === 'empty' ? [] : conversations});
    }
    if (u.pathname === '/api/v1/documents' && req.method === 'POST') {
      for await (const chunk of req) {};
      return json(res, {id:'00000000-0000-4000-8000-000000000009'});
    }
    return json(res, {items:u.pathname === '/api/v1/conversations/7/messages' ? messages : []});
  }
  if (u.pathname === '/fixture') {
    res.setHeader('Content-Type', 'text/html');
    return res.end('<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"><div id="mount"></div>');
  }
  if (u.pathname === '/photo.svg') {res.setHeader('Content-Type','image/svg+xml'); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="blue"/></svg>');}
  const file = path.resolve(root, '.' + u.pathname.replace(/^\/static/, ''));
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  try {res.setHeader('Content-Type', file.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(fs.readFileSync(file));} catch {res.writeHead(404).end();}
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH || undefined});
    for (const width of [1280, 390]) {
      requests = []; copies = new Map(); loseResponse = true; listMode = 'normal';
      const page = await browser.newPage({viewport:{width, height:844}}), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/fixture`);
      await page.evaluate(async () => {
        const {h, render} = await import('/static/vendor/preact/index.js');
        const {setMe} = await import('/static/app/session.js');
        setMe({id:2, first_name:'Получатель', username:'recipient'});
        const {ChatPage} = await import('/static/app/messages.js');
        render(h(ChatPage, {id:7}), document.getElementById('mount'));
      });
      const draft = page.getByRole('textbox', {name:'Сообщение', exact:true});
      await draft.fill('Мой черновик');
      await page.locator('input[aria-label="Выбрать файлы"]').setInputFiles({name:'draft.txt', mimeType:'text/plain', buffer:Buffer.from('draft')});
      await page.waitForFunction(() => document.querySelector('.chat-file-card') && !document.querySelector('.chat-file-card[aria-busy="true"]'));
      async function choose(id) {
        await page.locator(`#message-${id}`).getByRole('button', {name:'Действия с сообщением'}).click();
        await page.getByRole('button', {name:'↗ Переслать сообщение', exact:true}).click();
        await page.getByRole('dialog', {name:'Переслать сообщение', exact:true}).waitFor();
      }
      const dialog = page.getByRole('dialog', {name:'Переслать сообщение', exact:true});
      await choose(1);
      await dialog.getByText('Вложений: 2', {exact:true}).waitFor();
      const target = dialog.getByRole('button', {name:'Текущая беседа', exact:true});
      await target.waitFor();
      const posting = page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/conversations/7/messages'));
      await target.evaluate(button => {button.click(); button.click();});
      await posting;
      await page.keyboard.press('Escape');
      assert.equal(await dialog.isVisible(), true, 'Escape must not hide an in-flight send');
      await dialog.getByRole('button', {name:'Закрыть окно'}).click();
      assert.equal(await dialog.isVisible(), true);
      assert.equal(requests.length, 1, 'double click must not submit twice');
      releaseSend();
      await dialog.getByRole('alert').filter({hasText:'Ответ потерян'}).waitFor();
      await dialog.getByRole('button', {name:'Другая беседа', exact:true}).click();
      await dialog.getByRole('alert').filter({hasText:'Пересылка в эту беседу недоступна'}).waitFor();
      await target.click();
      await dialog.waitFor({state:'detached'});
      await page.locator('#message-100').waitFor();
      assert.equal(await page.locator('#message-100').count(), 1);
      assert.equal(requests.length, 3);
      assert.equal(requests[0].client_id, requests[2].client_id);
      assert.notEqual(requests[0].client_id, requests[1].client_id);
      assert.equal(copies.size, 1);
      for (const req of requests) {
        assert.deepEqual(Object.keys(req).sort(), ['client_id', 'forward_message_id', 'target']);
        assert.match(req.client_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
        assert.equal(req.forward_message_id, 1);
      }
      assert.equal(await draft.inputValue(), 'Мой черновик');
      assert.equal(await page.locator('.chat-file-card').count(), 1);
      await choose(2); // No body: attachments must still be forwardable.
      await dialog.getByText('Вложений: 1', {exact:true}).waitFor();
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= width + 1, `dialog fits ${width}px viewport`);
      await dialog.getByRole('button', {name:'Текущая беседа', exact:true}).click();
      await dialog.waitFor({state:'detached'});
      await page.locator('#message-101').waitFor();
      assert.equal(requests[3].forward_message_id, 2);
      assert.notEqual(requests[3].client_id, requests[0].client_id);
      assert.equal(copies.size, 2);
      listMode = 'empty'; await choose(1);
      await dialog.getByText('Нет доступных бесед.', {exact:true}).waitFor();
      await dialog.getByRole('button', {name:'Закрыть окно'}).click();
      listMode = 'error'; await choose(1);
      await dialog.getByRole('alert').filter({hasText:'Не удалось загрузить беседы'}).waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      listMode = 'wait';
      const loading = page.waitForRequest(r => r.url().endsWith('/api/v1/conversations'));
      await choose(1); await loading;
      await dialog.getByRole('button', {name:'Закрыть окно'}).click();
      const response = page.waitForResponse(r => r.url().endsWith('/api/v1/conversations'));
      listMode = 'normal'; releaseList(); await response;
      assert.equal(await dialog.count(), 0, 'late list response must not reopen the dialog');
      assert.equal(await draft.inputValue(), 'Мой черновик');
      assert.equal(await page.locator('.chat-file-card').count(), 1);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`PASS ${width}px: body + files, files only, same-chat update, retry deduplication, denied destination, preserved draft, double-click/close guard, empty/error/late list`);
    }
  } finally {releaseSend?.(); releaseList?.(); await browser?.close(); server.close();}
})().catch(e => {console.error(e); process.exitCode = 1;});
