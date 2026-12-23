import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { translate as t, useLocale } from "./i18n.js";
import { Post, get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

interface Preferences { topics: string[]; hidden_topics: string[]; hidden_words: string[]; hidden_authors: number[] }
const terms = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean);

export function FeedPreferences({ onSaved, source }: { onSaved: () => void; source?:Post }) {
 useLocale();
 const data = useLoad(() => get<Preferences>("/feed/preferences"), []);
 if (data.error) return <ErrorLine error={data.error} />;
 if (!data.data) return <Loading />;
 return <PreferenceForm initial={data.data} source={source} onSaved={onSaved} />;
}

function PreferenceForm({ initial, onSaved, source }: { source?:Post; initial: Preferences; onSaved: () => void }) {
 const [topics,setTopics] = useState(initial.topics.join(", "));
 const [hiddenTopics,setHiddenTopics] = useState(initial.hidden_topics.join(", "));
 const [words,setWords] = useState(initial.hidden_words.join(", "));
 const [authors,setAuthors] = useState(initial.hidden_authors.join(", "));
 const tags=[...new Set(Array.from((source?.text??"").matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu),x=>x[1].toLowerCase()))];
 const matched=tags.filter(tag=>initial.topics.some(x=>x.replace(/^#/,"").toLowerCase()===tag));
 const reasons:Record<string,string>={
   source:"Вы ставили реакции на записи этого автора или сообщества.",
   similar_tags:"Темы этой публикации встречались в записях, которые вам понравились.",
   learned_up:"Модель подняла запись в ленте по вашим реакциям и отметкам «Не интересно» на записи с похожими темами или из этого источника.",
   learned_down:"Модель понизила приоритет этой записи с учётом ваших реакций и отметок «Не интересно».",
   seen:"Вы уже видели эту запись, поэтому её приоритет ниже."
 };
 const factors=source?.recommendation_factors?.map(key=>reasons[key]).filter(Boolean)??[];
 const explanation:Record<string,string>={
   "По вашим интересам":matched.length?"В записи есть выбранные вами темы — "+matched.map(tag=>"#"+tag).join(", ")+".":"При подборе учитывались сохранённые интересы.",
   "Похоже на понравившееся":"Вы отмечали похожие темы, записи этого автора или сообщества.",
   "Новое и популярное":"На место в ленте влияют время публикации, реакции и комментарии.",
   "Сначала свежие":"В этой подборке записи упорядочены по времени публикации.",
 };
 const without=(value:string,tag:string)=>terms(value).filter(x=>x.replace(/^#/,"").toLowerCase()!==tag).join(", ");
 function toggle(tag:string,hide:boolean){
   const current=hide?hiddenTopics:topics;
   const filtered=without(current,tag);
   const active=terms(filtered).length!==terms(current).length;
   (hide?setHiddenTopics:setTopics)(active?filtered:[...terms(filtered),tag].join(", "));
   if(!active)(hide?setTopics:setHiddenTopics)(without(hide?topics:hiddenTopics,tag));
 }
 const author=String(source?.author.id);
 const excluded=terms(authors).includes(author);
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState<unknown>(null);
 const [saved,setSaved] = useState(false);
 async function save(e: Event) {
  e.preventDefault(); setBusy(true); setError(null); setSaved(false);
  try {
   const ids = terms(authors).map(Number);
   if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error(t("feed.invalid"));
   await put("/feed/preferences", { topics: terms(topics), hidden_topics: terms(hiddenTopics), hidden_words: terms(words), hidden_authors: ids });
   setSaved(true); onSaved();
  } catch(e) { setError(e); } finally { setBusy(false); }
 }
 return <form class="stack feed-preferences-form" onSubmit={save}>
  {source&&<fieldset disabled={busy}>
    <legend>{t("feed.why")}</legend>
    <p><strong>{reasonText(source.recommendation_reason??"")}</strong></p>
    {factors.length>0&&<ul>{factors.map(text=><li key={text}>{text}</li>)}</ul>}
    <p class="feed-explanation">{explanation[source.recommendation_reason??""]??"Запись доступна в выбранной ленте."} Можно изменить список тем или скрыть автора из рекомендаций.</p>
    <button type="button" class="chip" aria-pressed={excluded} onClick={()=>setAuthors((excluded?terms(authors).filter(x=>x!==author):[...terms(authors),author]).join(", "))}>
      {t(excluded?"feed.restoreAuthor":"feed.hideAuthor")} @{source.author.username}
    </button>
    {tags.map(tag=><div class="row" key={tag}>
      <button type="button" class="chip" aria-pressed={without(topics,tag)!==terms(topics).join(", ")} onClick={()=>toggle(tag,false)}>{t("feed.interest")} #{tag}</button>
      <button type="button" class="chip" aria-pressed={without(hiddenTopics,tag)!==terms(hiddenTopics).join(", ")} onClick={()=>toggle(tag,true)}>{t("feed.exclude")} #{tag}</button>
    </div>)}
  </fieldset>}
  <p class="hint">{t("feed.hint")}</p>
  <label>{t("feed.topics")}<input disabled={busy} value={topics} onInput={e=>setTopics(e.currentTarget.value)}/></label>
  <label>{t("feed.hidden")}<input disabled={busy} value={hiddenTopics} onInput={e=>setHiddenTopics(e.currentTarget.value)}/></label>
  <label>{t("feed.words")}<input disabled={busy} value={words} onInput={e=>setWords(e.currentTarget.value)}/></label>
  <label>{t("feed.authors")}<input disabled={busy} value={authors} onInput={e=>setAuthors(e.currentTarget.value)}/></label>
  <ErrorLine error={error} />
  <button class="primary" disabled={busy}>{t(busy?"feed.saving":"feed.save")}</button>
  {saved && <p role="status">{t("feed.saved")}</p>}
 </form>;
}

export function reasonText(reason:string){
 const keys:Record<string,string>={"По вашим интересам":"feed.match","Похоже на понравившееся":"feed.likes","Новое и популярное":"feed.popular"};
 return keys[reason]?t(keys[reason]):reason;
}
