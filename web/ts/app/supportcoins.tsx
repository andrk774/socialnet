import { AnimatedGift } from "./live-chat.js";
import { confirmTransfer } from "./wallet-guard.js";
import { CommunityPayment } from "./communitypayment.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { get, Page, post, UserCard } from "./api.js";
import { ChatGifts } from "./chatmedia.js";
import { coins } from "./coins.js";
import { me as currentUser, useMe } from "./session.js";
import { ErrorLine, Loading, Time, UserLink, useLoad } from "./ui.js";

interface Recipient { id: number; name: string; community?: boolean }

function Donate({ to, done }: { to: Recipient; done?: () => void }) {
  const me = useMe();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [sent, setSent] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const pending = useRef(false);
  const wallet = useLoad(() => get<{balance: number; debt: number}>("/wallet?limit=1"), []);
  if (!me?.email_verified) return <p>Для переводов <a href="/settings">подтвердите почту</a>.</p>;
  if (sent) return <p class="note" role="status">{sent}</p>;
  async function send(form: HTMLFormElement) {
    const amount = Number(new FormData(form).get("amount"));
    if (pending.current || sent) return;
    const payer = me?.id;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (!await confirmTransfer({amount, recipient: to.name, kind: to.community ? "community" : "person"})) return;
      if (!form.isConnected || currentUser()?.id !== payer) return;
      const result = await post<{balance: number}>(to.community ? `/communities/${to.id}/donate` : "/wallet/transfer", {
        amount, idempotency_key: key,
        ...(to.community ? {memo: "Поддержка сообщества"} : {memo: "Поддержка автора", to_user_id: to.id}),
      });
      celebrate("coins");
      setSent(`Спасибо! Перевод выполнен. Остаток — ${coins(result.balance)}.`);
      done?.();
    } catch (e) { setError(e); }
    finally { pending.current = false; setBusy(false); }
  }
  return <div>
    <p>Разовый перевод для «{to.name}». {wallet.data && <a href="/wallet">В кошельке · {coins(wallet.data.balance)}</a>}</p>
    <p class="muted">{to.community
      ? "Перевод не публикуется. Владелец и администраторы сообщества увидят ваше имя в кошельке."
      : "Перевод не публикуется. Автор увидит ваше имя в кошельке и уведомлении."}</p>
    <form onSubmit={e => { e.preventDefault(); void send(e.currentTarget); }}>
      <input name="amount" type="number" required min={1} max={1000000} disabled={busy} aria-label="Сумма перевода в монетах" placeholder="Сумма в монетах" />
      <button class="primary" disabled={busy}>{busy ? "Переводим…" : "Перевести монеты"}</button>
    </form>
    <ErrorLine error={error || wallet.error} />
  </div>;
}

interface Gift { id: number; gift: { name: string }; message: string; sender: UserCard | null; created_at: string }

export function Gifts({ recipient, before = 0 }: { recipient: number; before?: number }) {
  const [more, setMore] = useState(false);
  const list = useLoad(() => get<Page<Gift>>(`/users/${recipient}/gifts?before=${before}&limit=8`), []);
  if (list.error) return <ErrorLine error={list.error} />;
  if (!list.data) return <Loading />;
  if (!list.data.items.length) return before ? null : <p class="muted">Здесь появятся полученные подарки.</p>;
  return <div>
    {list.data.items.map(g => <article key={g.id}>
      <AnimatedGift name={g.gift.name}/> <strong>{g.gift.name}</strong> · {g.sender ? <UserLink user={g.sender} /> : "Аноним"} · <Time iso={g.created_at} />
      {g.message && <p>{g.message}</p>}
    </article>)}
    {!!list.data.next_cursor && (more ? <Gifts recipient={recipient} before={list.data.next_cursor} /> : <button class="link" onClick={() => setMore(true)}>Больше подарков</button>)}
  </div>;
}

export function ProfileSupport({ person, self }: { person: UserCard; self: boolean }) {
  const [open, setOpen] = useState(false);
  const [showGift, setShowGift] = useState(false);
  const [revision, setRevision] = useState(0);
  return <div class="sn-studio creator-support">
    <div class="row">
      <a href={"/digital?author=" + person.id}>{self ? "Мои товары и платные подписки" : "Подписки и товары автора"}</a>
      <button class="ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{self ? "Мои подарки" : "Подарки и донаты"}</button>
    </div>
    {open && <section>
      {!self && <div>
        <Donate key={person.id} to={{id: person.id, name: "@" + person.username}} />
        {showGift ? <ChatGifts recipient={person.id} username={person.username} close={() => setShowGift(false)} onSent={() => setRevision(n => n + 1)} />
          : <button class="ghost" onClick={() => setShowGift(true)}>Отправить подарок</button>}
      </div>}
      <h2>Подарки в профиле</h2>
      <Gifts key={revision} recipient={person.id} />
    </section>}
  </div>;
}

function CommunityBalance({ id, owner, revision }: { id: number; owner:boolean; revision:number }) {
  const wallet = useLoad(() => get<{balance: number}>(`/communities/${id}/wallet?limit=1`), [id,revision]);
  return <div>
    <ErrorLine error={wallet.error} />
    {wallet.data && <p>Кошелёк сообщества · <strong>{coins(wallet.data.balance)}</strong></p>}
    <button class="link" onClick={wallet.reload}>Обновить баланс</button>
    {owner && wallet.data && <CommunityPayment id={id} balance={wallet.data.balance} update={balance=>wallet.set({balance})}/>}
  </div>;
}

export function CommunitySupport({ id, name, admin, owner=false }: { id: number; name: string; admin: boolean; owner?:boolean }) {
  const [open, setOpen] = useState(false);
  const [revision, setRevision] = useState(0);
  const [visited,setVisited]=useState(false);
  return <div class="sn-studio creator-support">
    <button class="ghost" aria-expanded={open} onClick={() => {setVisited(true);setOpen(!open)}}>{admin ? "Кошелёк и донаты сообщества" : "Поддержать сообщество"}</button>
    {visited && <section hidden={!open}>
      {admin && <CommunityBalance revision={revision} id={id} owner={owner} />}
      <Donate key={id} to={{id, name, community: true}} done={() => setRevision(n => n + 1)} />
    </section>}
  </div>;
}
