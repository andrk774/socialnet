import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {trackNavigationAborts} from './navigation-aborts.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');

let releaseNavigation;
const navigationReady = new Promise(resolve => {releaseNavigation = resolve;});
const server = createServer((request, response) => {
  if (request.url.startsWith('/hold') || request.url.startsWith('/api/v1/product-events') || request.url==='/api/v1/posts/1/view') {
    response.writeHead(200, {'Content-Type': 'text/plain'});
    response.write('pending');
    return;
  }
  if (request.url === '/broken') {request.socket.destroy(); return;}
  const send = () => {response.writeHead(200, {'Content-Type': 'text/html'}); response.end('<main>Ready</main>');};
  if (request.url === '/next') void navigationReady.then(send);
  else send();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const benign = trackNavigationAborts(page, {bestEffortPostPaths: ['/api/v1/product-events', /^\/api\/v1\/posts\/[1-9]\d*\/view$/]});
  const failures = new Map();
  page.on('requestfailed', request => failures.set(new URL(request.url()).pathname + new URL(request.url()).search, benign(request)));
  await page.goto(base);

  // Aborting a read while staying on the page must remain a test failure.
  const sameRead = page.waitForRequest(request => request.url().endsWith('/hold?same'));
  await page.evaluate(() => {
    window.controller = new AbortController();
    void fetch('/hold?same', {signal: window.controller.signal}).catch(() => {});
  });
  await sameRead;
  const sameFailure = page.waitForEvent('requestfailed', request => request.url().endsWith('/hold?same'));
  await page.evaluate(() => window.controller.abort());
  await sameFailure;
  assert.equal(failures.get('/hold?same'), false);
  const sameTelemetry=page.waitForEvent('requestfailed',request=>request.url().endsWith('/api/v1/product-events?same'));
  await page.evaluate(async()=>{const controller=new AbortController();const response=await fetch('/api/v1/product-events?same',{method:'POST',body:'test',signal:controller.signal});void response.text().catch(()=>{});controller.abort();});
  await sameTelemetry;assert.equal(failures.get('/api/v1/product-events?same'),false,'same-page telemetry abort remains visible');

  // Start final reads and a mutation from the departing document, after goto
  // begins. Keep that document alive until both requests can be cancelled.
  await page.evaluate(() => {
    window.addEventListener('beforeunload', () => {
      const controller = new AbortController();
      const signal = controller.signal;
      void Promise.all([
        fetch('/hold?late', {signal}),
        fetch('/hold?write', {method: 'POST', body: 'test', signal}),
        fetch('/api/v1/product-events', {method: 'POST', body: 'test', signal}),
        fetch('/api/v1/posts/1/view', {method: 'POST', body: 'test', signal}),
      ]).then(responses => {
        for (const response of responses) void response.text().catch(() => {});
        controller.abort();
      }).catch(() => {});
    });
  });
  const readFailure = page.waitForEvent('requestfailed', request => request.url().endsWith('/hold?late'));
  const writeFailure = page.waitForEvent('requestfailed', request => request.url().endsWith('/hold?write'));
  const telemetryFailure=page.waitForEvent('requestfailed',request=>request.url().endsWith('/api/v1/product-events'));
  const viewFailure=page.waitForEvent('requestfailed',request=>request.url().endsWith('/api/v1/posts/1/view'));
  // Chromium does not consistently emit requestfailed for fetches discarded
  // during document teardown. Explicitly cancel real requests while navigation
  // is pending, then commit only after Playwright has observed their failures.
  await Promise.all([
    page.goto(base + '/next'), readFailure, writeFailure, telemetryFailure, viewFailure,
    Promise.all([readFailure, writeFailure, telemetryFailure, viewFailure]).then(() => releaseNavigation()),
  ]);
  assert.equal(failures.get('/hold?late'), true, 'old-document read cancelled by navigation');
  assert.equal(failures.get('/hold?write'), false, 'aborted mutation must still fail');
  assert.equal(benign(await readFailure), true, 'old-document read reported after navigation');
  assert.equal(benign(await writeFailure), false, 'mutation reported after navigation must still fail');
  assert.equal(benign(await telemetryFailure),true,'only named best-effort telemetry can be cancelled with its document');
  assert.equal(benign(await viewFailure),true,'best-effort view counter discarded during navigation');

  const broken = page.waitForEvent('requestfailed', request => request.url().endsWith('/broken'));
  await page.evaluate(() => {void fetch('/broken').catch(() => {});});
  await broken;
  assert.equal(failures.get('/broken'), false, 'a real network failure must still fail');
  console.log('navigation aborts: late read, mutation, same-page abort and network failure verified');
} finally {
  releaseNavigation();
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
