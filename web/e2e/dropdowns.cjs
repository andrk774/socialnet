const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const origin = process.argv[2];
assert.ok(origin.startsWith('http://127.0.0.1:'));

async function run(browser) {
  const errors = [];
  const page = await browser.newPage({ locale: 'ru-RU', serviceWorkers: 'block' });
  page.setDefaultTimeout(6000);
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    window.dials = [];
    window.addEventListener('socialnet-call', e => {
      e.stopImmediatePropagation();
      window.dials.push([e.detail.peer.username, e.detail.video]);
    }, true);
  });
  const login = await page.request.post(origin + '/api/v1/auth/login', {
    data: {email:'alice@example.com',password:'password-alice'}
  });
  assert.equal(login.status(), 200);
  const query = page.locator('#call-query');
  const results = page.locator('.call-results');
  const bob = results.locator('.call-person').filter({hasText:'@bob'});
  const chosen = page.locator('.call-picker > .call-candidate');
  for (const width of [1240, 320]) {
    await page.setViewportSize({width, height: 750});
    await page.goto(origin + '/calls');
    await query.click();
    await bob.waitFor();
    assert.equal(await results.locator('.call-person').count(), 1);
    assert.ok(await results.evaluate(s => s.scrollWidth <= s.clientWidth + 1));
    if (process.env.EFFECT_SHOTS) await page.locator('.calls-page header.library-panel').first().screenshot({
      path:process.env.EFFECT_SHOTS+'/calls'+width+'.png'
    });
    await query.press('ArrowDown');
    assert.ok(await bob.evaluate(b => b === document.activeElement));
    await page.keyboard.press('Escape');
    await results.waitFor({state:'detached'});
    await page.locator('.call-query button').click();
    await bob.click();
    await chosen.waitFor();
    assert.deepEqual(await page.evaluate(() => window.dials), []);
    await chosen.locator('[aria-label="Позвонить"]').click();
    await query.click();
    await query.fill('@bo');
    await bob.waitFor();
    await results.locator('.call-hint').waitFor({state:'detached'});
    assert.equal(await bob.count(), 1);
    await query.fill('carol');
    await results.locator('.call-person').filter({hasText:'@carol'}).waitFor();
    await results.locator('[aria-label="Видео"]').click();
    assert.deepEqual(await page.evaluate(() => window.dials), [['bob',false],['carol',true]]);
    await query.click();
    await bob.waitFor();
    await page.locator('.calls-page h1').first().click();
    await results.waitFor({state:'detached'});
    await page.goto(origin + '/settings?tab=general');
    const picker = page.locator('#motion-search');
    await picker.click();
    if (await page.evaluate(() => CSS.supports('appearance','base-select'))) {
      await page.locator('#motion-search:open').waitFor();
      const rect = await picker.locator('option:checked').boundingBox();
      assert.ok(rect && rect.x >= 0 && rect.x + rect.width <= width + 1, JSON.stringify(rect));
    }
    await page.keyboard.press('Escape');
    await picker.selectOption('off');
    assert.equal(await picker.inputValue(), 'off');
    console.log('PASS calls, search, keyboard and settings at', width);
  }
  assert.deepEqual(errors, []);
}
(async () => {
  const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH});
  try {await run(browser);} finally {await browser.close();}
})().catch(e => {console.error(e); process.exitCode = 1;});
