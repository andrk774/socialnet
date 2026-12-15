// Run with Playwright and Chromium. No traffic reaches the target sites.
// This checks the SocialNet copy of the component, not sessions in other apps.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const {readFileSync} = require("node:fs");

const base = "https://id.mangoecosystem.ru/admin/mango-ecosystem/console/mango";
const panels = new Map([
  ["id", base + "/"],
  ["social", "https://social.mangoecosystem.ru/admin"],
  ["messenger", "https://messenger.mangoecosystem.ru/admin/"],
  ["cloud", "https://cloud.mangoecosystem.ru/#/admin"],
  ["store", base + "/admin/apps"],
  ["mail", "https://mangoecosystem.ru/work/admin/mail"],
  ["ai", "https://mangoecosystem.ru/work/admin/ai"],
  ["lab", base + "/lab"]
]);
const asset = name => readFileSync(path.join(__dirname, "../web/static", name), "utf8");
const script = asset("projects.js");
const style = asset("projects.css");

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || undefined,
    args: ["--host-resolver-rules=MAP * ~NOTFOUND"]});
  try {
    const page = await browser.newPage({serviceWorkers: "block", reducedMotion: "reduce"});
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.setDefaultTimeout(8000);
    await page.route("**/*", route => {
      const req = route.request();
      // URL fragments (CloudBox) are not sent over HTTP.
      const panel = [...panels].find(([, url]) => req.url() === url.split("#")[0]);
      if (!panel || !req.isNavigationRequest() || req.headers().referer) {
        errors.push(req.url());
        return route.abort();
      }
      return route.fulfill({contentType: "text/html", body: `<!doctype html><meta charset="utf-8">
        <style>${style}</style><section class="admin"><mango-projects current="${panel[0]}"></mango-projects>
        </section><script>${script}</script>`});
    });
    const open = () => page.getByRole("button", {name: "Проекты", exact: true}).click();
    const dialog = page.getByRole("dialog");
    const links = dialog.locator("a");
    for (const width of [1280, 360]) {
      await page.setViewportSize({width, height: 780});
      await page.goto(base + "/");
      const keys = [...panels.keys()];
      for (const [index, key] of keys.entries()) {
        assert.equal(page.url(), panels.get(key));
        await open();
        assert.equal(await links.count(), panels.size);
        assert.equal(await dialog.locator("[aria-current]").getAttribute("href"), panels.get(key));
        assert.equal(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth), true);
        for (const [target, url] of panels) {
          const anchor = links.filter({has: page.locator(`[data-mp="${target}"]`)});
          assert.equal(await anchor.getAttribute("href"), url);
          assert.equal(await anchor.getAttribute("referrerpolicy"), "no-referrer");
        }
        const search = dialog.getByRole("searchbox");
        await search.fill("несуществующий проект");
        assert.equal(await dialog.locator("a:visible").count(), 0);
        assert.equal(await dialog.getByRole("status").isVisible(), true);
        await search.fill("cloudbox");
        assert.equal(await dialog.locator("a:visible").count(), 1);
        assert.equal(await dialog.locator("a:visible").getAttribute("href"), panels.get("cloud"));
        await search.fill("");
        await dialog.locator("[aria-current]").click();
        await dialog.waitFor({state: "detached"});
        assert.equal(page.url(), panels.get(key));
        await open();
        const next = keys[(index + 1) % keys.length];
        await links.filter({has: page.locator(`[data-mp="${next}"]`)}).click();
        await page.waitForURL(panels.get(next));
      }
      console.log(`PASS ${width}px: 8 panels, 64 links, 8 intercepted switches, filter, active state`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch(e => {console.error(e); process.exitCode = 1;});
