import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { fullName, get, Post, UserCard } from "./api.js";
import { useLocale } from "./i18n.js";
import { useMe } from "./session.js";

// This preference is local to a browser and account. Never write post IDs,
// names or counts to storage. Retain the setting in memory if storage is denied.
const prefix = "sn-hide-counts-";
const fallback = new Map<string, boolean>();
const changed = "sn-hide-counts-changed";
function read(key:string) {
  if (fallback.has(key)) return fallback.get(key)!;
  try { return localStorage.getItem(key) === "1"; } catch { return false; }
}
function usePreference(key:string) {
  const [, refresh] = useState(0);
  useEffect(() => {
    const update = (event:Event) => {
      if (event instanceof StorageEvent && event.key && event.key !== key) return;
      refresh(n => n+1);
    };
    window.addEventListener("storage",update);
    window.addEventListener(changed,update);
    return () => {
      window.removeEventListener("storage",update);
      window.removeEventListener(changed,update);
    };
  },[key]);
  return read(key);
}

export function useHiddenCounts() {
  return usePreference(prefix + useMe()?.id);
}

export function ReaderSettings() {
  const en = useLocale() === "en";
  const user = useMe();
  const key = prefix + user?.id;
  const checked = usePreference(key);
  const [temporary, setTemporary] = useState(false);
  if (!user) return null;
  function save(hide:boolean) {
    try {
      if (hide) localStorage.setItem(key,"1");
      else localStorage.removeItem(key);
      fallback.delete(key);
      setTemporary(false);
    } catch {
      fallback.set(key,hide);
      setTemporary(true);
    }
    window.dispatchEvent(new Event(changed));
  }
  return <section class="stack">
    <h2>{en ? "Reading posts" : "Чтение записей"}</h2>
    <label class="settings-row">
      <span>{en ? "Hide reaction and share counts" : "Скрывать число реакций и репостов"}</span>
      <input type="checkbox" checked={checked} onChange={e=>save(e.currentTarget.checked)}/>
    </label>
    <small class="muted">{en ? "On this browser, open Post actions → Statistics to see the counts."
      : "В этом браузере показатели можно посмотреть в меню записи «Действия» → «Статистика»."}</small>
    <SafetyPractice/>
    {temporary && <small role="status">{en ? "Storage unavailable. This setting lasts until reload."
      : "Хранилище недоступно. Выбор сохранится до перезагрузки страницы."}</small>}
  </section>;
}

export function PostStatistics({post}:{post:Post}) {
  const en = useLocale() === "en";
  const [open,show] = useState(false);
  if (!useHiddenCounts()) return null;
  return <div>
    <button type="button" class="chip" aria-expanded={open} onClick={()=>show(!open)}>{en ? "Statistics" : "Статистика"}</button>
    {open && <p role="status">{en ? "Reactions" : "Реакции"} · {post.likes_count} · {en ? "Shares" : "Репосты"} · {post.shares_count ?? 0}</p>}
  </div>;
}

export function CommentNotice({post}:{post:Post}) {
  const user = useMe();
  const en = useLocale() === "en";
  if (!user) return null;
  let text = en ? "Everyone with access to the original can read your reply."
    : "Ответ увидят все, кому доступен оригинал.";
  if (post.community) text = en ? "Your reply goes to the original post. Community visibility rules apply."
    : "Ответ появится под оригиналом. Видимость зависит от правил сообщества.";
  else if (post.audience === "everyone") text = en ? "Original post set to Everyone. On an open profile your reply will be public."
    : "У оригинала выбрана аудитория «Все». В открытом профиле ваш ответ будет публичным.";
  else if (post.audience === "friends") text = en ? "Only the author and their friends with access can read your reply."
    : "Ответ виден автору и его друзьям с доступом к оригиналу.";
  else if (post.audience === "list") text = en ? "Only the author and selected friends with access can read your reply."
    : "Ответ виден автору и выбранным друзьям с доступом к оригиналу.";
  else if (post.audience === "only_me") text = en ? "Only the author can read your reply." : "Ответ виден только автору записи.";
  return <small class="muted" style={{display:"block",lineHeight:1.45,overflowWrap:"anywhere"}}>
    {en ? "Reply as " : "Отвечаете как "}<bdi>{fullName(user)} (@{user.username})</bdi>. {text}
  </small>;
}

// Showing a handle is a disambiguation aid, never a verdict about a person.
export function MixedName({user}:{user:UserCard}) {
  const en = useLocale() === "en";
  const name = fullName(user).normalize("NFC");
  const scripts = [/\p{Script=Latin}/u, /\p{Script=Cyrillic}/u, /\p{Script=Greek}/u];
  if (scripts.filter(re=>re.test(name)).length < 2) return null;
  return <small title={en ? "Mixed alphabets. Check the profile address." : "В имени разные алфавиты. Проверьте адрес профиля."}>
    {" · "}<bdi dir="ltr">@{user.username}</bdi>
  </small>;
}

type Peer = UserCard & {relationship?:{status?:string}};
export function PeerIdentity({user,loaded=false}:{user:Peer;loaded?:boolean}) {
  const en = useLocale() === "en";
  const [profile,set] = useState<Peer|null>(null);
  useEffect(()=>{
    let active=true;
    if (!loaded) get<Peer>("/users/"+user.id).then(value=>{
      if (active && value.id===user.id) set(value);
    },()=>{if (active) set(null);});
    return ()=>{active=false;};
  },[user.id,loaded]);
  const peer = loaded ? user : profile?.id===user.id ? profile : null;
  const status = peer?.relationship?.status;
  const stranger = status==="none" || status==="request_received" || status==="request_sent";
  return <small class="muted" style={{display:"block"}}>
    <a href={"/u/"+encodeURIComponent(peer?.username||user.username)}><bdi dir="ltr">@{peer?.username||user.username}</bdi></a>
    {stranger ? (en ? " · Not a friend" : " · Не в друзьях") : status==="friends" ? (en ? " · Friend" : " · В друзьях") : ""}
  </small>;
}

// Owner-only sample, separate from the action to restrict past posts.
export function GuestPosts({owner}:{owner:number}) {
  const current = useMe();
  const en = useLocale() === "en";
  const [busy,loading] = useState(false);
  const [error,failed] = useState(false);
  const [result,update] = useState<{count:number;posts:Post[]}|null>(null);
  if (owner !== current?.id) return null;
  async function inspect() {
    if (busy) return;
    loading(true);
    failed(false);
    update(null);
    try {
      const {count,sample} = await get<{count:number;sample:number[]}>("/users/me/public-posts");
      const posts = await Promise.all(sample.slice(0,5).map(id=>get<Post>("/posts/"+id)));
      if (posts.some((p,i)=>p.id!==sample[i] || p.author.id!==owner || p.audience!=="everyone" || !!p.community)) throw new Error();
      update({count,posts});
    } catch { failed(true); }
    finally { loading(false); }
  }
  return <div class="stack">
    <button type="button" class="chip" disabled={busy} onClick={inspect}>{en ? "Review public posts and photos" : "Проверить открытые записи и фото"}</button>
    {error && <p role="alert">{en ? "Could not verify the list. Try again." : "Не удалось сверить список. Повторите проверку."}</p>}
    {result && <div>
      <p role="status">{en ? "Personal posts set to Everyone" : "Личных записей с аудиторией «Все»"} · {result.count}</p>
      <small>{en ? "Up to five recent examples. Distribution and individual restrictions may vary."
        : "До пяти последних примеров. Распространение и доступ конкретного человека могут различаться."}</small>
      {result.posts.map(p=><p key={p.id} style={{overflowWrap:"anywhere"}}>
        <a href={"/p/"+p.id}>№{p.id} {p.text.slice(0,90)}</a>
        {" · "}{en ? "Photos" : "Фото"} · {p.photos.length}
      </p>)}
    </div>}
  </div>;
}

// No tracking, chat access or contact with another person.
function SafetyPractice() {
  const en = useLocale() === "en";
  const [answer,choose] = useState<"refuse"|"accept"|null>(null);
  return <details class="stack">
    <summary>{en ? "Safety exercise for families" : "Семейная тренировка безопасности"}</summary>
    <p>{en ? "Someone online says “Come alone. Don’t tell anyone.” What would you do?"
      : "Знакомый из сети пишет «Приходи один и никому не говори». Как поступишь?"}</p>
    <div class="row" style={{flexWrap:"wrap"}}>
      <button type="button" class="chip" aria-pressed={answer==="refuse"} onClick={()=>choose("refuse")}>{en ? "Refuse and tell a trusted adult" : "Откажусь и расскажу взрослому"}</button>
      <button type="button" class="chip" aria-pressed={answer==="accept"} onClick={()=>choose("accept")}>{en ? "Agree to go alone" : "Соглашусь пойти один"}</button>
    </div>
    {answer && <p role="status">{answer==="refuse" ? (en ? "Good choice. " : "Верно. ") : (en ? "Try again. " : "Попробуй ещё раз. ")}
      {en ? "A request for secrecy can put you at risk. Stay away, keep your address private and tell a trusted adult. You can block and report the person."
        : "Просьба скрыть встречу может быть опасной. Не ходи на встречу, не называй адрес и обратись к взрослому, которому доверяешь. Можно заблокировать собеседника и пожаловаться."}</p>}
  </details>;
}

export function DocumentHint() {
  const en = useLocale() === "en";
  return <small class="chat-picker-hint">{en ? "Before sharing a document, remove addresses, ID numbers and unrelated fields from a copy. Check the attached version."
    : "Перед отправкой документа скройте в копии адрес, номер паспорта и лишние поля. Проверьте, что прикрепили именно копию."}</small>;
}

export function MeetingDraft({draft,apply}:{draft:string;apply:(next:string)=>void}) {
  const en = useLocale() === "en";
  const [place,setPlace] = useState("");
  const next = (draft ? draft+"\n" : "") + (en ? "Suggested meeting place — " : "Предлагаю встретиться — ") + place.trim();
  return <details class="stack">
    <summary>{en ? "Arrange a public meeting without GPS" : "Предложить место встречи без GPS"}</summary>
    <label>{en ? "Choose a busy public place. Keep your home address private." : "Выберите людное место. Домашний адрес можно не указывать."}
      <input type="text" maxLength={120} autoComplete="off" value={place} placeholder={en ? "At the main library entrance" : "У входа в центральную библиотеку"}
        onInput={event=>setPlace(event.currentTarget.value)}/>
    </label>
    {next.length>4000 && <small role="alert">{en ? "Shorten the draft." : "Сократите текст черновика."}</small>}
    <button type="button" class="chip" disabled={!place.trim() || next.length>4000} onClick={()=>apply(next)}>
      {en ? "Add to draft" : "Добавить в черновик"}
    </button>
  </details>;
}
