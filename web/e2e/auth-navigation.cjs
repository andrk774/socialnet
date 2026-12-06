// Real clicks must load server routes, while ordinary app links stay in the SPA.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const staticRoot = path.resolve(__dirname, '../static');
const base = process.env.SOCIALNET_URL || 'https://social.mangoecosystem.ru';
const candidate = process.argv.includes('--candidate');
const checks = [];

(async () => {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.end('<script type="module" src="/static/app/router.js"></script>' +
        '<a id="app" href="/music">Music</a>' +
        '<a id="auth" href="/api/v1/auth/oidc/mango/start">Sign in</a>' +
        '<a id="file" href="/media/example">File</a>' +
        '<a id="legal" href="/legal/privacy">Privacy</a>');
    } else if (url.pathname.startsWith('/static/')) {
      const file = path.resolve(staticRoot, '.' + url.pathname.slice(7));
      assert(file.startsWith(staticRoot + path.sep));
      res.setHeader('Content-Type', 'text/javascript');
      res.end(fs.readFileSync(file));
    } else if (url.pathname === '/api/v1/auth/oidc/mango/start') {
      res.writeHead(302, {Location: '/identity-login'}); res.end();
    } else { res.setHeader('Content-Type', 'text/html'); res.end('<h1>Server response</h1>'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({headless: true});
  try {
    const local = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage();
    await page.goto(local);
    await page.evaluate(() => { window.__sameDocument = true; });
    await page.locator('#app').click();
    assert.equal(new URL(page.url()).pathname, '/music');
    assert.equal(await page.evaluate(() => window.__sameDocument), true);
    checks.push('Ordinary links keep SPA navigation');
    for (const [id, destination] of [['auth', '/identity-login'], ['file', '/media/example'], ['legal', '/legal/privacy']]) {
      await page.goto(local);
      await page.locator('#' + id).click();
      await page.waitForURL(local + destination);
      await page.getByRole('heading', {name: 'Server response'}).waitFor();
      checks.push(id + ' loads its server response');
    }
    await page.close();
    for (const width of [1440, 390]) {
      const context = await browser.newContext({viewport: {width, height: 900}, serviceWorkers: 'block'});
      if (candidate) await context.route(base + '/static/app/bundle.js**', route => route.fulfill({
        body: fs.readFileSync(path.join(staticRoot, 'app/bundle.js')), contentType: 'text/javascript'
      }));
      const p = await context.newPage();
      const errors = [];
      p.on('pageerror', error => errors.push(error.message));
      await p.goto(base, {waitUntil: 'domcontentloaded', timeout: 60000});
      const auth = p.locator('a[href="/api/v1/auth/oidc/mango/start"]');
      await auth.waitFor();
      let requests = 0;
      p.on('request', r => { if (r.isNavigationRequest() && new URL(r.url()).pathname === '/api/v1/auth/oidc/mango/start') requests++; });
      await auth.click();
      await p.waitForURL(u => u.hostname === 'id.mangoecosystem.ru', {timeout: 45000});
      await p.locator('#username').waitFor({timeout: 30000});
      assert.equal(requests, 1);
      assert.deepEqual(errors, []);
      checks.push(width + 'px: real Mango ID login form reached with one navigation');
      if (process.env.AUTH_SCREENSHOT_DIR) await p.screenshot({path: path.join(process.env.AUTH_SCREENSHOT_DIR, `socialnet-login-${candidate ? 'candidate' : 'live'}-${width}.png`)});
      await context.close();
    }
    console.log(JSON.stringify({candidate, passed: checks.length, checks}, null, 2));
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(error => { console.error(error); process.exitCode = 1; });
