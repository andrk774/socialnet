const { chromium } = require("playwright"),
  assert = require("node:assert/strict");
const errors = [];
const [url, cid, eid, rid, photo, chat, bid] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || undefined,
    headless: true,
  });
  try {
    async function device(name, width) {
      const p = await browser.newPage({ viewport: { width, height: 940 } });
      p.setDefaultTimeout(20000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("response", (r) => {
        if (r.status() >= 400)
          console.log(r.status(), new URL(r.url()).pathname);
      });
      // Same-origin document without the app shell. Mount the real feature components below.
      await p.goto(url + "/static/styles.css");
      await p.evaluate(async (name) => {
        document.body.replaceChildren();
        const root = document.createElement("div");
        document.body.append(root);
        const { h, render } = await import("/static/vendor/preact/index.js");
        const api = await import("/static/app/api.js");
        await api.login(name + "@example.com", "password-" + name);
        const { setMe } = await import("/static/app/session.js");
        setMe(await api.get("/users/me"));
        const { startRealtime } = await import("/static/app/realtime.js");
        startRealtime();
        window.mount = async (file, component, props) => {
          render(null, root);
          const mod = await import("/static/app/" + file + ".js");
          render(h(mod[component], props), root);
        };
      }, name);
      await p.addStyleTag({ url: url + "/static/styles.css" });
      return p;
    }
    const a = await device("teamone", 1280),
      b = await device("teamtwo", 390);
    const mount = (page, f, c, props = {}) =>
      page.evaluate(
        ([f, c, props]) => window.mount(f, c, props),
        [f, c, props],
      );
    const click = (p, name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    await Promise.all(
      [a, b].map((p) => mount(p, "messages", "ChatPage", { id: +chat })),
    );
    await b.getByText("Original message", { exact: true }).waitFor();
    await b.waitForFunction(() => document.querySelector(".reaction-bar"));
    await click(a, "Выбрать реакцию");
    await a.getByRole("dialog").getByText("🔥", { exact: true }).click();
    await b.getByText("🔥 1").waitFor();
    console.log("PASS two users realtime reactions");
    await click(b, "Действия с сообщением");
    await click(b, "↩ Ответить");
    await b.locator(".chat-form textarea").fill("Reply text");
    await b.locator(".chat-send").click();
    await a.locator(".reply-preview").waitFor();
    console.log("PASS reply preview");
    await click(b, "Действия с сообщением");
    await click(b, "☆ Отметить как важное");
    await b
      .locator(".message-author")
      .filter({ hasText: "★" })
      .first()
      .waitFor();
    await mount(b, "important-messages", "ImportantMessages");
    await click(b, "★ Важные сообщения");
    await b.getByRole("searchbox").fill("Original");
    await b.getByText("Original message", { exact: true }).waitFor();
    console.log("PASS important search");
    await mount(a, "discussions", "Discussions", { id: +cid });
    await a.getByLabel("Название темы").fill("New topic");
    await a.getByLabel("Текст темы").fill("First entry");
    await click(a, "Создать тему");
    await click(a, "Ответы в теме");
    await a.locator("article textarea").fill("First reply");
    await click(a, "Ответить в теме");
    await a.getByText("First reply").waitFor();
    await click(a, "Закрыть тему");
    await click(a, "Открыть тему");
    await click(a, "Закрепить тему");
    await a.getByText("Открепить тему").waitFor();
    console.log("PASS discussions");
    await mount(a, "posts", "PostList", {
      path: "/communities/" + cid + "/posts",
      empty: "empty",
    });
    await click(a, "Закрепить публикацию");
    await click(a, "Открепить публикацию");
    await a.getByText("Закрепить публикацию", { exact: true }).waitFor();
    console.log("PASS pin and unpin");
    await mount(a, "shared-albums", "SharedAlbums", {
      photos: [{ id: photo, thumb_url: "/media/" + photo + "/thumb" }],
    });
    await a.locator("select option").nth(1).waitFor({ state: "attached" });
    await a.locator("select").selectOption({ index: 1 });
    await a.getByPlaceholder("ID участника").fill(bid);
    await click(a, "Открыть доступ");
    await a.getByText("Отозвать доступ").waitFor();
    await click(a, "Выбрать снимок");
    await a.getByPlaceholder("Подпись к снимку").fill("Climb");
    await click(a, "Сохранить в общем альбоме");
    await a.locator("figure").waitFor();
    await mount(b, "shared-albums", "SharedAlbums", { photos: [] });
    await b.locator("select option").nth(1).waitFor({ state: "attached" });
    await b.locator("select").selectOption({ index: 1 });
    await b.waitForFunction(
      () => document.querySelector("figure img")?.naturalWidth > 0,
    );
    console.log("PASS shared album with image bytes");
    await mount(b, "calendar", "Calendar", { community: +cid });
    await b.getByText(/Team reunion/).waitFor();
    await mount(b, "calendar", "Reminder", { id: +eid });
    await Promise.all([
      b.waitForResponse(
        (r) => r.url().endsWith("/reminder") && r.request().method() === "GET",
      ),
      b.locator("select").selectOption("60"),
    ]);
    await mount(b, "calendar", "Calendar", { due: true });
    await b.getByText(/Team reunion/).waitFor();
    console.log("PASS calendar reminder");
    await mount(a, "route-team", "RouteTeam", { id: rid });
    await a.getByPlaceholder("ID участника").fill(bid);
    await a.locator("select").first().selectOption("editor");
    await click(a, "Назначить роль");
    await a.getByText("Отозвать доступ").waitFor();
    await mount(b, "route-team", "RouteTeam", { id: rid });
    await b.locator("textarea").fill("Summit reached");
    await click(b, "Отправить черновик");
    await b.getByText("Summit reached").waitFor();
    await mount(a, "route-team", "RouteTeam", { id: rid });
    await click(a, "Одобрить для команды");
    await a.getByText("Вернуть в черновики").waitFor();
    console.log("PASS route team");
    await mount(b, "community-answers", "CommunityAnswers", { id: +cid });
    await b.locator("summary").click();
    await b.getByRole("searchbox").fill("Northcamp");
    await click(b, "Искать в сообществе");
    await b.locator("blockquote").nth(1).waitFor();
    await click(b, "Собрать материалы похода");
    await b.getByRole("heading", { name: "Снаряжение" }).waitFor();
    console.log("PASS post and wiki, no provider");
    await mount(b, "posts", "PostList", {
      path: "/feed?mode=recommendations",
      empty: "nothing",
    });
    await click(b, "Почему я это вижу?");
    await b.getByText("Скрыть автора @teamone").click();
    await click(b, "Сохранить настройки");
    await b.getByText("nothing", { exact: true }).waitFor();
    console.log("PASS recommendations");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.log(e.message.slice(0, 450));
  process.exitCode = 1;
});
