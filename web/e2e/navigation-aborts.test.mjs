import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {trackNavigationAborts} from './navigation-aborts.mjs';
const {chromium} = createRequire(import.meta.url)('playwright');

let releaseNavigation;
const navigationReady = new Promise(resolve => {releaseNavigation = resolve;});
const server = createServer((request, response) => {
  if (request.url.startsWith('/hold')) {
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
  const benign = trackNavigationAborts(page);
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

  // Start final reads and a mutation from the departing document, after goto
  // begins. Keep that document alive until both requests can be cancelled.
  await page.evaluate(() => {
    window.addEventListener('beforeunload', () => {
      const controller = new AbortController();
      const signal = controller.signal;
      void Promise.all([
        fetch('/hold?late', {signal}),
        fetch('/hold?write', {method: 'POST', body: 'test', signal}),
      ]).then(responses => {
        for (const response of responses) void response.text().catch(() => {});
        controller.abort();
      }).catch(() => {});
    });
  });
  const readFailure = page.waitForEvent('requestfailed', request => request.url().endsWith('/hold?late'));
  const writeFailure = page.waitForEvent('requestfailed', request => request.url().endsWith('/hold?write'));
  // Chromium does not consistently emit requestfailed for fetches discarded
  // during document teardown. Explicitly cancel real requests while navigation
  // is pending, then commit only after Playwright has observed their failures.
  await Promise.all([
    page.goto(base + '/next'), readFailure, writeFailure,
    Promise.all([readFailure, writeFailure]).then(() => releaseNavigation()),
  ]);
  assert.equal(failures.get('/hold?late'), true, 'old-document read cancelled by navigation');
  assert.equal(failures.get('/hold?write'), false, 'aborted mutation must still fail');
  assert.equal(benign(await readFailure), true, 'old-document read reported after navigation');
  assert.equal(benign(await writeFailure), false, 'mutation reported after navigation must still fail');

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
