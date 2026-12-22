const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const events = [];
const requests = [];
const server = http.createServer(async (req, res) => {
  if (req.url === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<title>API retry test</title>'); return; }
  if (['/api.js','/entry-source.js'].includes(req.url)) { res.setHeader('Content-Type', 'text/javascript'); res.end(fs.readFileSync(path.join(__dirname, '../static/app', req.url))); return; }
  if (req.url === '/api/v1/auth/refresh') {
    events.push('refresh');
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ access_token: 'synthetic-retry-session' }));
    return;
  }
  if (req.url === '/api/v1/retry-probe') {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ method: req.method, body });
    res.setHeader('Content-Type', 'application/json');
    if (req.headers.authorization !== 'Bearer synthetic-retry-session') {
      // Flush headers first: fetch() resolves while the rejected body is still
      // arriving. Refresh must not start until this original response is read.
      res.writeHead(401);
      res.write('{"error":');
      setTimeout(() => { events.push('rejected-body-complete'); res.end('{"code":"unauthorized","message":"expired"}}'); }, 150);
      return;
    }
    events.push('retry');
    res.end('{"saved":true}');
    return;
  }
  res.writeHead(404).end();
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port);
    const result = await page.evaluate(async () => {
      const { post } = await import('/api.js');
      return post('/retry-probe', { message: 'preserve this mutation' });
    });
    assert.deepEqual(result, { saved: true });
    assert.deepEqual(events, ['rejected-body-complete', 'refresh', 'retry']);
    assert.deepEqual(requests, Array(2).fill({ method: 'POST', body: '{"message":"preserve this mutation"}' }));
    console.log('PASS: expired-session response is consumed before refresh; retry preserves method/body');
  } finally {
    await browser.close();
    server.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; server.close(); });
