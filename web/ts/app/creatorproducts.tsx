import { Fragment, h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, Page, post } from "./api.js";
import { coins } from "./coins.js";
import { query } from "./router.js";
import { useMe } from "./session.js";
import { Empty, ErrorLine, Loading, useLoad } from "./ui.js";

interface Wallet { balance: number; debt: number }

interface Product {
  id: number;
  author_id: number;
  username: string;
  kind: "subscription" | "digital";
  title: string;
  description: string;
  price: number;
  archived: boolean;
  body?: string;
  sales?: number;
  expires_at?: string;
}

function PublishProduct({ reload }: { reload: () => void }) {
  const [subscription, setSubscription] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState(false);
  async function publish(form: HTMLFormElement) {
    const f = new FormData(form);
    const price = Number(f.get("price"));
    if (busy || !confirm(`Опубликовать «${f.get("title")}» за ${coins(price)}? После публикации можно остановить продажи. Цена и исходный текст останутся прежними.`)) return;
    setBusy(true);
    setSent(false);
    setError(null);
    try {
      await post("/creator-products", {
        kind: f.get("kind"), title: f.get("title"), description: f.get("description"), body: f.get("body"), price,
      });
      form.reset();
      setSubscription(false);
      setSent(true);
      reload();
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <details class="sn-panel">
    <summary>Создать товар или платную подписку</summary>
    <p>Укажите, что получит покупатель. Добавляйте только материалы, на публикацию которых у вас есть права.</p>
    <form onSubmit={e => { e.preventDefault(); void publish(e.currentTarget); }}>
      <label>Формат
        <select value={subscription ? "subscription" : "digital"} name="kind" onChange={e => setSubscription(e.currentTarget.value === "subscription")}>
          <option value="digital">Текстовый файл (.txt) · разовая покупка</option>
          <option value="subscription">Материалы автора · доступ на 30 дней</option>
        </select>
      </label>
      <label>Название<input name="title" required maxLength={120} placeholder={subscription ? "Дневник путешественника" : "Чек-лист для похода"} /></label>
      <label>Описание в магазине<textarea name="description" required rows={2} maxLength={600} /></label>
      <label>Цена в монетах{subscription && " за 30 дней"}<input type="number" name="price" required min={1} max={100000} /></label>
      <label>{subscription ? "Первая запись для подписчиков" : "Текст файла для покупателя"}<textarea name="body" required rows={6} maxLength={16000} /></label>
      <small>Текст увидят только покупатели и вы. {subscription && "После публикации можно добавлять новые записи. Автопродления нет."}</small>
      <button class="primary" disabled={busy}>{busy ? "Публикуем…" : "Опубликовать"}</button>
    </form>
    <ErrorLine error={error} />
    {sent && <p class="note" role="status">Опубликовано. Видимость зависит от настроек профиля и поиска.</p>}
  </details>;
}

function saveText(product: Product) {
  if (!product.body) return;
  const url = URL.createObjectURL(new Blob([product.body], {type: "text/plain;charset=utf-8"}));
  const file = document.createElement("a");
  file.href = url;
  file.download = `socialnet-${product.id}.txt`;
  file.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ProductCard({ item, reload, wallet }: { item: Product; reload: () => void; wallet?: Wallet }) {
  const me = useMe();
  const [key] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState("");
  const own = item.author_id === me?.id;
  const sub = item.kind === "subscription";
  const insufficient = wallet && (wallet.balance < item.price || wallet.debt > 0);
  const path = "/creator-products/" + item.id;
  const remaining = 64000 - [...(item.body ?? "")].length - 2;

  async function change(question: string, perform: () => Promise<string>) {
    if (lock.current || !confirm(question)) return;
    lock.current = true;
    setBusy(true);
    setStatus("");
    setError(null);
    try { setStatus(await perform()); reload(); }
    catch (e) { setError(e); }
    finally { lock.current = false; setBusy(false); }
  }
  function buy() {
    const terms = sub ? "30 дней доступа без автопродления" : "текстовый файл (.txt)";
    void change(`Перевести ${coins(item.price)} автору @${item.username} за «${item.title}»? Вы получите ${terms}.`, async () => {
      const receipt = await post<{balance: number; replayed: boolean}>(path + "/buy", {price: item.price, idempotency_key: key});
      return (receipt.replayed ? "Покупка уже учтена." : "Оплачено.") + " Баланс — " + coins(receipt.balance) + ".";
    });
  }
  return <section class="creator-item">
    <header>
      <span class="creator-kind">{sub ? "Подписка · 30 дней" : "Текстовый файл · TXT"}</span>
      <a href={"/u/" + item.username}>@{item.username}</a>
    </header>
    <h2>{item.title}</h2>
    <p>{item.description}</p>
    {item.archived && <p class="muted">Продажи остановлены</p>}
    {item.expires_at && <p class="note">{item.body ? "Доступ до " : "Срок доступа истёк "}{new Date(item.expires_at).toLocaleString("ru")}</p>}
    {item.body && <details class="creator-reader">
      <summary>{sub ? "Читать записи" : "Открыть материал"}</summary>
      <p>{item.body}</p>
      {!sub && <button type="button" class="ghost" onClick={() => saveText(item)}>Скачать .txt</button>}
    </details>}
    {!own && !item.body && !item.archived && <>
      <button class="primary" disabled={busy || !me?.email_verified || insufficient} onClick={buy}>
        {sub ? "Подписаться на 30 дней" : "Купить"} · {coins(item.price)}
      </button>
      {!me?.email_verified ? <p>Для покупки <a href="/settings">подтвердите почту</a>.</p> :
        insufficient && <p class="muted">{wallet.debt ? "Погасите долг в кошельке." : "Недостаточно монет."} <a href="/wallet">Открыть кошелёк</a></p>}
    </>}
    {own && <>
      <p class="muted">{coins(item.price)} · Продаж за всё время — {item.sales}</p>
      {sub && (remaining > 0 ? <details>
        <summary>Добавить запись для подписчиков</summary>
        <form onSubmit={e => {
          e.preventDefault();
          const form = e.currentTarget;
          const body = String(new FormData(form).get("body"));
          void change("Добавить запись в начало подборки? Её увидят действующие и новые подписчики.", async () => {
            await post(path + "/notes", {body});
            form.reset();
            return "Запись добавлена.";
          });
        }}>
          <label>Текст записи<textarea required rows={4} name="body" maxLength={Math.min(remaining, 16000)} /></label>
          <small>Осталось места в подборке — {remaining.toLocaleString("ru")} симв.</small>
          <button class="primary" disabled={busy}>Добавить</button>
        </form>
      </details> : <p>Подборка достигла лимита в 64 000 символов.</p>)}
      {!item.archived && <button class="ghost" disabled={busy} onClick={() => change("Остановить продажи? Купленные материалы останутся в библиотеке покупателей.", async () => {
        await del(path);
        return "Продажи остановлены.";
      })}>Остановить продажи</button>}
    </>}
    {status && <p role="status">{status}</p>}
    <ErrorLine error={error} />
  </section>;
}

function Catalog({ filters, own, library, base, before }: { filters: string; own: boolean; library: boolean; base: string; before: number }) {
  const me = useMe();
  const products = useLoad(() => get<Page<Product>>(`/creator-products?limit=10${filters}${before ? "&before=" + before : ""}`), []);
  const wallet = useLoad(() => get<Wallet>("/wallet?limit=1"), []);
  const reload = () => { products.reload(); wallet.reload(); };
  const data = products.data;
  return <>
    {wallet.data && <p><a href="/wallet">В кошельке · {coins(wallet.data.balance)}</a>{wallet.data.debt > 0 && " · Для покупок погасите долг"}</p>}
    {own && !before && (me?.email_verified ? <PublishProduct reload={reload} /> : <p>Для публикации <a href="/settings">подтвердите почту</a>.</p>)}
    <ErrorLine error={products.error || wallet.error} />
    {!data && !products.error && <Loading />}
    {!data?.items.length && data && <Empty>{before ? "Больше материалов нет." : library ? "Здесь появятся купленные материалы и подписки на авторов." : own ? "Создайте первую публикацию для магазина." : "Пока нет материалов в продаже."}</Empty>}
    {data?.items.map(item => <ProductCard key={item.id} item={item} reload={reload} wallet={wallet.data} />)}
    <nav class="row" aria-label="Страницы магазина">
      {!!before && <a href={base}>В начало</a>}
      {data?.next_cursor && <a href={base + (filters ? "&" : "?") + "before=" + data.next_cursor}>Следующая страница →</a>}
    </nav>
  </>;
}

export function DigitalShop() {
  const me = useMe();
  const library = query("library") === "1";
  const author = library ? 0 : Number(query("author")) || 0;
  const own = author === me?.id;
  const before = Number(query("before")) || 0;
  const filters = library ? "&library=1" : author ? "&author=" + author : "";
  const base = "/digital" + (filters ? "?" + filters.slice(1) : "");
  return <div class="sn-studio creator-shop">
    <section>
      <h1>Магазин цифровых товаров</h1>
      <p>Скачивайте текстовые материалы или читайте записи авторов по подписке на 30 дней. Монеты получает автор. Автопродления нет.</p>
      <nav aria-label="Магазин">
        <a href="/digital" aria-current={!library && !author ? "page" : undefined}>Витрина</a>
        <a href="/digital?library=1" aria-current={library ? "page" : undefined}>Мои покупки и подписки</a>
        {me && <a href={"/digital?author=" + me.id} aria-current={own ? "page" : undefined}>Мои товары</a>}
        {!!author && !own && <a href={base} aria-current="page">У автора</a>}
      </nav>
    </section>
    <Catalog key={base + ":" + before} filters={filters} own={own} library={library} base={base} before={before} />
  </div>;
}
