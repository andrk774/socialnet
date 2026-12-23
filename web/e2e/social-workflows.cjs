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
    await click(b,"Эмодзи");await click(b,"Еда");
    await b.locator(".mango-emoji-grid").getByText("🥭",{exact:true}).click();
    assert.equal(await b.locator(".chat-form textarea").inputValue(),"🥭");
    await b.locator(".chat-form textarea").fill("");
    await click(b,"Стикеры");
    await b.locator(".mango-stamps button").first().click();
    await b.getByAltText("Предпросмотр стикера").waitFor();
    assert.equal(await b.getByLabel("Название стикера").first().inputValue(),"Привет!");
    await b.keyboard.press("Escape");
    console.log("PASS emoji categories and starter sticker preview");
    await click(a, "Выбрать реакцию");
    await a.getByRole("dialog").getByText("🔥", { exact: true }).click();
    await b.getByText("🔥 1").waitFor();
    await click(a, "Выбрать реакцию");
    const palette = a.locator("dialog .reaction-picker button");
    await palette.nth(71).waitFor();
    assert.equal(await palette.count(),72);
    await click(a,"🥭");
    await b.getByText("🥭 1",{exact:true}).waitFor();
    await b.getByText("🔥 1",{exact:true}).waitFor({state:"detached"});
    await click(b,"Выбрать реакцию");
    assert(await b.locator("dialog").evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    await click(b,"🥭");
    await a.getByText("🥭 2",{exact:true}).waitFor();
    await click(b,"🥭 2");await click(b,"Снять реакцию");
    await a.getByText("🥭 1",{exact:true}).waitFor();
    console.log("PASS two users realtime reactions, 72 icons, replace and remove");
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
    await a.getByText("Создать канал",{exact:true}).click();
    await a.getByLabel("Название канала").fill("Новости");
    await a.getByLabel("Роль по интересам").fill("Читатель");
    await click(a,"Добавить канал");
    await click(a,"＋ Читатель");await a.getByText("✓ Читатель",{exact:true}).waitFor();
    await click(a,"# Новости");
    await a.getByLabel("Тип темы").selectOption("question");
    await a.getByLabel("Название темы").fill("Как участвовать?");
    await a.getByLabel("Текст темы").fill("Где найти программу?");
    await click(a,"Создать тему");
    await a.getByText("Интерес · Читатель",{exact:true}).waitFor();
    await a.getByLabel("Канал обсуждений").selectOption("mine");
    await a.getByLabel("Показать темы").selectOption("unresolved");
    await click(a,"Ответы в теме");
    await a.locator("article textarea").fill("В разделе событий");
    await click(a,"Ответить в теме");
    await click(a,"Отметить как решение");
    await a.getByText("Подходящих тем пока нет.").waitFor();
    await a.getByLabel("Показать темы").selectOption("solved");
    await a.locator(".forum-solution").filter({hasText:"В разделе событий"}).waitFor();
    console.log("PASS discussions, channel, subscription, badge, question and answer");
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
    await b.getByRole("link", {name: /· Team reunion$/}).waitFor();
    await mount(b, "calendar", "Reminder", { id: +eid });
    await Promise.all([
      b.waitForResponse(
        (r) => r.url().endsWith("/reminder") && r.request().method() === "GET",
      ),
      b.locator("select").selectOption("60"),
    ]);
    await mount(b, "calendar", "Calendar", { due: true });
    await b.getByRole("link", {name: /· Team reunion$/}).waitFor();
    console.log("PASS calendar reminder");
    await mount(a, "route-team", "RouteTeam", { id: rid });
    await a.getByPlaceholder("ID участника").fill(bid);
    await a.locator("form").filter({
      has: a.getByRole("button", {name: "Назначить роль", exact: true}),
    }).locator("select").selectOption("editor");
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
    await mount(a, "discover", "MarketPage");
    await click(a, "Обмен и помощь");
    await click(a, "Обменяю");
    await a.getByText("Разместить объявление · Обменяю").click();
    await a.getByLabel("Заголовок", {exact:true}).fill("Набор фломастеров");
    await a.getByLabel("Описание", {exact:true}).fill("Ищу цветные карандаши");
    await a.getByRole("button",{name:"Опубликовать для друзей"}).waitFor();
    await a.getByLabel("Кто увидит объявление").selectOption("everyone");
    await click(a, "Опубликовать для всех");
    await a.getByText(/Объявление опубликовано/).waitFor();
    await mount(b, "discover", "MarketPage");
    await click(b, "Обмен и помощь");
    await click(b, "Обменяю");
    await b.getByText(/Ищу цветные карандаши/).first().waitFor();
    assert(await b.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1));
    console.log("PASS exchange with two users, selected audience, mobile feed");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.log(e.message.slice(0, 450));
  process.exitCode = 1;
});
