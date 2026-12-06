// Runs the real compiled MusicPage against loopback-only fixture APIs.
// Usage: node tools/music-library-tests/web.mjs [compiled-app-directory] [artifact-directory]
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, dirname, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../vkui-pilot/node_modules/playwright/index.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const appDir = resolve(process.argv[2] || resolve(root, 'web/static/app'));
const artifacts = resolve(process.argv[3] || resolve(root, 'tmp/music-library-web'));
await mkdir(artifacts, { recursive: true });
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
const missing = '99999999-9999-4999-8999-999999999999';
const tracks = ids.map((id, i) => ({ id, title: `Fixture ${i + 1}`, artist: 'Music QA', duration_sec: 2, url: '/fixture.wav', in_my_music: true }));
const wav = Buffer.alloc(44 + 16000 * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const unexpected = [];
const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Music library regression fixture</title><link rel="stylesheet" href="/static/styles.css">
<link rel="stylesheet" href="/static/mobile-layout.css"><body><main id="app"></main><script type="module">
import {h,render} from '/static/vendor/preact/index.js';
import {MusicPage} from '/static/app/music.js';
import {navigate} from '/static/app/router.js';
window.navigate=navigate;
const onPlayerChange=s=>window.playerSnapshot=s?{title:s.title,paused:s.paused}:null;
render(h(MusicPage,{userId:42,onPlayerChange}),document.getElementById('app'));
</script></body></html>`;
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (pathname.startsWith('/api/v1/')) {
    const path = pathname.slice('/api/v1'.length);
    const match = path.match(/^\/tracks\/([^/]+)$/);
    if (match) {
      const track = tracks.find(t => t.id === match[1]);
      return json(track ? 200 : 404, track || { error: 'not_found' });
    }
    if (path === '/users/42/music') return json(200, { items: tracks, next_cursor: null, total: tracks.length });
    if (['/users/42/playlists', '/users/42/friends', '/music/catalog'].includes(path)) return json(200, { items: [], next_cursor: null });
    if (/^\/tracks\/[^/]+\/listen$/.test(path) && req.method === 'POST') return json(200, {});
    unexpected.push(`${req.method} ${path}`); return json(404, { error: 'unexpected_fixture_request' });
  }
  if (pathname === '/fixture.wav') { res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length }); return res.end(wav); }
  if (pathname === '/music') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(html); }
  if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (pathname.startsWith('/static/')) {
    const base = pathname.startsWith('/static/app/') ? appDir : resolve(root, 'web/static');
    const relative = pathname.slice(pathname.startsWith('/static/app/') ? '/static/app/'.length : '/static/'.length);
    const target = resolve(base, relative);
    if (!target.startsWith(base + sep)) { res.writeHead(403); return res.end(); }
    try { const body = await readFile(target); res.writeHead(200, { 'Content-Type': mime[extname(target)] || 'application/octet-stream' }); return res.end(body); }
    catch { unexpected.push(`missing asset ${pathname}`); }
  }
  res.writeHead(404); res.end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
const failures = [];
let passed = 0;
async function test(name, run, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const errors = [];
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    errors.push(`external request ${route.request().url()}`); return route.abort();
  });
  await context.addInitScript(() => {
    window.playCalls = 0;
    const originalPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) { window.playCalls++; return originalPlay.apply(this, args); };
  });
  const page = await context.newPage();
  page.on('pageerror', e => errors.push(e.message));
  try { await run(page); assert.deepEqual(errors, []); passed++; console.log(`PASS ${name}`); }
  catch (e) { failures.push(name); console.error(`FAIL ${name}: ${e.stack}`); await page.screenshot({ path: resolve(artifacts, `failure-${failures.length}.png`) }).catch(() => {}); }
  finally { await context.close(); }
}
const open = (page, id) => page.goto(`${origin}/music${id ? '?track=' + id : ''}`);
const current = (page, title) => page.waitForFunction(title => window.playerSnapshot?.title === title, title);
const flush = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('sn-player-state-42')));
async function gate(page, id) {
  let unlock, seen;
  const held = new Promise(resolve => { unlock = resolve; });
  const started = new Promise(resolve => { seen = resolve; });
  await page.route(`**/api/v1/tracks/${id}`, async route => { seen(); await held; await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(tracks.find(t => t.id === id)) }); }, { times: 1 });
  return { started, async release() { const response = page.waitForResponse(r => r.url().endsWith(`/api/v1/tracks/${id}`)); unlock(); await response; await flush(page); } };
}
try {
  await test('shared link opens the exact track paused, persists it, and follows SPA navigation', async page => {
    await open(page, ids[0]); await current(page, 'Fixture 1');
    await page.waitForFunction(() => document.querySelector('.music-deck .deck-play')?.getAttribute('aria-label') === 'Воспроизвести');
    assert.equal(await page.evaluate(() => window.playCalls), 0);
    assert.deepEqual((await stored(page)).ids, [ids[0]]);
    await page.evaluate(id => window.navigate('/music?track=' + id), ids[1]); await current(page, 'Fixture 2');
    assert.deepEqual((await stored(page)).ids, [ids[1]]);
    assert.equal(await page.evaluate(() => window.playCalls), 0);
  });
  await test('unavailable link explains failure and preserves the previous saved queue', async page => {
    const saved = { ids: [ids[2]], position: 0, elapsed: 1, repeat: 'off', shuffle: false };
    await page.addInitScript(saved => localStorage.setItem('sn-player-state-42', JSON.stringify(saved)), saved);
    await open(page, missing);
    await page.getByText('Трек по ссылке недоступен.', { exact: false }).waitFor();
    assert.deepEqual(await stored(page), saved);
    assert.equal(await page.locator('.music-deck').count(), 0);
  });
  await test('malformed and duplicate link parameters do not request an arbitrary track', async page => {
    const requested = [];
    page.on('request', req => { if (new URL(req.url()).pathname.match(/\/tracks\//)) requested.push(req.url()); });
    for (const suffix of ['?track=not-a-uuid', `?track=${ids[0]}&track=${ids[1]}`]) {
      await page.goto(origin + '/music' + suffix);
      await page.getByRole('button', { name: 'Слушать: Music QA — Fixture 1', exact: true }).waitFor();
      await flush(page);
      assert.equal(await page.locator('.music-deck').count(), 0);
    }
    assert.deepEqual(requested, []);
  });
  await test('late response from the previous link cannot replace the new track', async page => {
    const pending = await gate(page, ids[0]);
    await open(page, ids[0]); await pending.started;
    await page.getByRole('button', { name: 'Моя музыка', exact: true }).waitFor();
    await page.evaluate(id => window.navigate('/music?track=' + id), ids[1]); await current(page, 'Fixture 2');
    await pending.release();
    assert.equal(await page.evaluate(() => window.playerSnapshot.title), 'Fixture 2');
    assert.deepEqual((await stored(page)).ids, [ids[1]]);
  });
  await test('a manual song choice wins over an outstanding shared-link request', async page => {
    const pending = await gate(page, ids[0]);
    await open(page, ids[0]); await pending.started;
    await page.getByRole('button', { name: 'Моя музыка', exact: true }).click();
    await page.getByRole('button', { name: 'Слушать: Music QA — Fixture 3', exact: true }).click();
    await current(page, 'Fixture 3'); await pending.release();
    assert.equal(await page.evaluate(() => window.playerSnapshot.title), 'Fixture 3');
  });
  await test('existing saved queue still restores without autoplay when no link is supplied', async page => {
    await page.addInitScript(ids => localStorage.setItem('sn-player-state-42', JSON.stringify({ ids, position: 1, elapsed: 1, repeat: 'queue', shuffle: false })), ids.slice(0, 2));
    await open(page); await current(page, 'Fixture 2');
    assert.equal(await page.evaluate(() => window.playCalls), 0);
    assert.deepEqual((await stored(page)).ids, ids.slice(0, 2));
  });
  await test('mobile link opens the player and keyboard focus opens the full player', async page => {
    await open(page, ids[0]); await current(page, 'Fixture 1');
    const full = page.getByRole('button', { name: 'Открыть полноэкранный плеер', exact: true });
    await full.focus(); await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor();
    await page.screenshot({ path: resolve(artifacts, 'web-track-link-mobile.png'), fullPage: false });
  }, { viewport: { width: 390, height: 844 }, isMobile: true, deviceScaleFactor: 1 });
  await test('transfer opens by keyboard, keeps background inert and Escape returns to its trigger', async page => {
    await open(page);
    const trigger = page.getByRole('button', { name: 'Перенос из других сервисов', exact: true });
    assert.equal(await page.getByText('Импорт музыки и обложек из файлов', { exact: true }).isVisible(), false);
    await trigger.focus(); await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Перенос музыки', exact: true });
    await dialog.waitFor();
    await dialog.getByText('Импорт музыки и обложек из файлов', { exact: true }).waitFor();
    await dialog.getByText('Перенос из VK через расширение', { exact: true }).waitFor();
    await trigger.evaluate(el => el.focus());
    assert.equal(await trigger.evaluate(el => el === document.activeElement), false);
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      // Native modal dialogs may hand focus to browser chrome (activeElement=body),
      // but must never allow an interactive element in the background to receive it.
      assert.equal(await dialog.evaluate(el => document.activeElement === document.body || el.contains(document.activeElement)), true);
    }
    await page.screenshot({ path: resolve(artifacts, 'music-transfer-desktop.png') });
    await dialog.getByRole('button', { name: 'Закрыть окно', exact: true }).focus();
    await page.keyboard.press('Escape');
    assert.equal(await dialog.isVisible(), false);
    assert.equal(await trigger.evaluate(el => el === document.activeElement), true);
  });
  await test('closing transfer preserves file choices and parsed tracks without uploading', async page => {
    await open(page);
    const trigger = page.getByRole('button', { name: 'Перенос из других сервисов', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'Перенос музыки', exact: true });
    await dialog.getByText('Импорт музыки и обложек из файлов', { exact: true }).click();
    await dialog.getByLabel(/^Список JSON/).setInputFiles({ name: 'music.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify([{ file: 'fixture.wav', title: 'Import fixture', artist: 'QA', playlists: [] }])) });
    await dialog.getByLabel(/^Аудиофайлы и обложки/).setInputFiles({ name: 'fixture.wav', mimeType: 'audio/wav', buffer: wav });
    await dialog.getByText('Import fixture', { exact: false }).waitFor();
    await dialog.getByRole('button', { name: 'Закрыть окно', exact: true }).click();
    await trigger.click();
    await dialog.getByText('Import fixture', { exact: false }).waitFor();
    assert.equal(await dialog.getByLabel(/^Аудиофайлы и обложки/).evaluate(el => el.files[0].name), 'fixture.wav');
    await dialog.getByText('Перенос из VK через расширение', { exact: true }).click();
    await dialog.getByRole('button', { name: 'Получить список из расширения', exact: true }).waitFor();
    await page.screenshot({ path: resolve(artifacts, 'music-transfer-expanded.png') });
    await page.keyboard.press('Escape');
  });
  for (const colorScheme of ['light', 'dark']) {
    await test(`mobile ${colorScheme} transfer from the player fits the screen and does not start playback`, async page => {
      await open(page, ids[0]); await current(page, 'Fixture 1');
      const trigger = page.getByRole('button', { name: 'Перенос из других сервисов', exact: true });
      assert.equal(await trigger.count(), 1);
      await trigger.tap();
      const dialog = page.getByRole('dialog', { name: 'Перенос музыки', exact: true });
      await dialog.waitFor();
      const box = await dialog.boundingBox();
      assert.ok(box.x >= 0 && box.x + box.width <= 391 && box.y >= 0 && box.y + box.height <= 845);
      await dialog.getByText('Перенос из VK через расширение', { exact: true }).tap();
      assert.equal(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth), true);
      await page.screenshot({ path: resolve(artifacts, `music-transfer-mobile-${colorScheme}.png`) });
      await dialog.getByRole('button', { name: 'Закрыть окно', exact: true }).tap();
      assert.equal(await page.evaluate(() => window.playCalls), 0);
    }, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, colorScheme });
  }
  assert.deepEqual(unexpected, []);
  console.log(`${passed} passed; ${failures.length} failed`);
  if (failures.length) process.exitCode = 1;
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
