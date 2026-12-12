const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '../static');
const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/static/styles.css"></head><body><div id="test"></div><script type="module">
import {h,render} from '/static/vendor/preact/index.js';
import {setLocale} from '/static/app/i18n.js';
import {setMe} from '/static/app/session.js';
import {SecurityFactor} from '/static/app/securityfactor.js';
setMe({id:1,two_factor_enabled:false});
window.changeLocale=setLocale;
render(h(SecurityFactor),document.querySelector('#test'));
window.ready=true;
</script></body></html>`;
(async () => {
  const calls = [];
  let enabled = false, federated = false, linked = true, failSettings = false;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.end(html);
    }
    if (url.pathname.startsWith('/api/')) {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        calls.push({path: url.pathname, method: req.method, body});
        res.setHeader('Content-Type', 'application/json');
        let data = {};
        if (url.pathname.endsWith('/security-methods')) {
          if (failSettings) { res.statusCode = 503; return res.end(JSON.stringify({error:'unavailable'})); }
          data = {local_password: !federated, mango_linked: linked, mango_security_url: linked ? 'https://id.example.invalid/security' : ''};
        } else if (url.pathname.endsWith('/2fa/setup')) data = {secret: 'SYNTHETICTESTKEY'};
        else if (url.pathname.endsWith('/2fa/enable')) { enabled = true; data = {backup_codes: ['synthetic-one', 'synthetic-two']}; }
        else if (url.pathname.endsWith('/2fa/disable')) enabled = false;
        else if (url.pathname.endsWith('/users/me')) data = {id: 1, two_factor_enabled: enabled};
        else if (url.pathname.includes('/localization/')) data = {locale: url.pathname.split('/').at(-1), strings: {}};
        res.end(JSON.stringify(data));
      });
      return;
    }
    const file = path.resolve(root, '.' + url.pathname.replace(/^\/static/, ''));
    if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.statusCode = 404; return res.end(); }
    res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/css');
    res.end(fs.readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({headless: true, ...(process.env.CHROME_PATH ? {executablePath: process.env.CHROME_PATH} : {})});
    const page = await browser.newPage({viewport: {width: 1280, height: 900}});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const postCalls = () => calls.filter(c => c.method === 'POST');
    async function languageRoundTrip() {
      const before = postCalls().length;
      await page.evaluate(() => changeLocale('ru'));
      await page.getByRole('dialog', {name:'Двухфакторная аутентификация', exact:true}).waitFor();
      await page.evaluate(() => changeLocale('en'));
      await page.getByRole('dialog', {name:'Two-factor authentication', exact:true}).waitFor();
      assert.equal(postCalls().length, before, 'changing language must not submit a security action');
    }
    async function checkWidths() {
      for (const width of [1280, 390]) {
        await page.setViewportSize({width, height: 900});
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        const dialog = page.getByRole('dialog');
        if (await dialog.count() && await dialog.isVisible()) assert(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      }
    }
    await page.goto('http://127.0.0.1:' + server.address().port);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(() => changeLocale('en'));
    await page.getByRole('button', {name:'Set up', exact:true}).click();
    await page.getByLabel('Current password', {exact:true}).fill('synthetic-password');
    await languageRoundTrip();
    assert.equal(await page.getByLabel('Current password', {exact:true}).inputValue(), 'synthetic-password');
    await checkWidths();
    await page.getByRole('button', {name:'Continue', exact:true}).click();
    await page.getByText('SYNTHETICTESTKEY', {exact:true}).waitFor();
    await page.getByLabel('One-time code', {exact:true}).fill('123456');
    await languageRoundTrip();
    assert.equal(await page.getByLabel('One-time code', {exact:true}).inputValue(), '123456');
    await page.getByText('SYNTHETICTESTKEY', {exact:true}).waitFor();
    await page.getByRole('button', {name:'Enable', exact:true}).click();
    await page.getByRole('heading', {name:'Save your backup codes', exact:true}).waitFor();
    await languageRoundTrip();
    assert.equal(await page.locator('.backup-codes').innerText(), 'synthetic-one\nsynthetic-two');
    await checkWidths();
    await page.getByRole('button', {name:'I have saved the codes', exact:true}).click();
    await page.getByText('Two-factor authentication is enabled', {exact:true}).waitFor();
    await page.locator('.settings-row').getByRole('button', {name:'Disable', exact:true}).click();
    await page.getByLabel('Current password', {exact:true}).fill('synthetic-password');
    await page.getByLabel('One-time code', {exact:true}).fill('654321');
    await languageRoundTrip();
    assert.equal(await page.getByLabel('Current password', {exact:true}).inputValue(), 'synthetic-password');
    assert.equal(await page.getByLabel('One-time code', {exact:true}).inputValue(), '654321');
    await page.getByRole('dialog').getByRole('button', {name:'Disable', exact:true}).click();
    await page.getByText('You can strengthen your account security', {exact:true}).waitFor();
    assert.deepEqual(postCalls().map(c => ({path:c.path, body:JSON.parse(c.body)})), [
      {path:'/api/v1/users/me/2fa/setup', body:{password:'synthetic-password'}},
      {path:'/api/v1/users/me/2fa/enable', body:{code:'123456'}},
      {path:'/api/v1/users/me/2fa/disable', body:{password:'synthetic-password', code:'654321'}}
    ]);
    await page.getByRole('button', {name:'Set up', exact:true}).click();
    await page.getByLabel('Current password', {exact:true}).fill('discard-me');
    await page.getByRole('button', {name:'Cancel', exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await page.getByRole('button', {name:'Set up', exact:true}).click();
    assert.equal(await page.getByLabel('Current password', {exact:true}).inputValue(), '');
    federated = true;
    await page.reload();
    const link = page.getByRole('link', {name:'Manage security in Mango ID ↗', exact:true});
    await link.waitFor();
    assert.equal(await link.getAttribute('href'), 'https://id.example.invalid/security');
    await page.getByText('Return to this tab after setup. The status of Mango ID two-factor authentication is not checked automatically here.', {exact:true}).waitFor();
    await checkWidths();
    linked = false;
    await page.reload();
    await page.getByText('Security is managed by your sign-in provider', {exact:true}).waitFor();
    await page.getByText('Open your sign-in provider’s security settings.', {exact:true}).waitFor();
    failSettings = true;
    await page.reload();
    await page.getByRole('button', {name:'Reload security settings', exact:true}).waitFor();
    failSettings = false;
    await page.getByRole('button', {name:'Reload security settings', exact:true}).click();
    await page.getByText('Security is managed by your sign-in provider', {exact:true}).waitFor();
    assert.equal(postCalls().length, 3);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({mockApi:true, passwordPreserved:true, codeAndSecretPreserved:true, backupCodesPreserved:true, originalPayloads:true, cancelClearsPassword:true, federatedGuidance:true, retry:true, widths:[1280,390], pageErrors:errors}));
  } finally {
    if (browser) await browser.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
