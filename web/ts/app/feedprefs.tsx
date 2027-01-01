import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { translate as t, useLocale } from "./i18n.js";
import { Post, get, put, post, type FeedPreferencesData as Preferences } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

type Level = "hide" | "less" | "normal" | "more";
const defaults = ["музыка", "путешествия", "спорт", "игры", "технологии", "фото", "кино"];
const topic = (value:string) => value.trim().replace(/^#/,"").toLowerCase();
const valid = (tag:string) => /^[\p{L}\p{N}_]{1,64}$/u.test(tag);
const terms = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean);

export function FeedPreferences({ onSaved, source }: { onSaved: () => void; source?:Post }) {
 useLocale();
 const data = useLoad(() => get<Preferences>("/feed/preferences"), []);
 if (data.error) return <ErrorLine error={data.error} />;
 if (!data.data) return <Loading />;
 return <PreferenceForm initial={data.data} source={source} onSaved={onSaved} />;
}

function PreferenceForm({ initial, onSaved, source }: { source?:Post; initial: Preferences; onSaved: () => void }) {
 const en = useLocale() === "en";
 const supportsLess = Array.isArray(initial.reduced_topics);
 const levels: Level[] = supportsLess ? ["hide","less","normal","more"] : ["hide","normal","more"];
 const labels = en ? {hide:"Hide",less:"Less often",normal:"Normal",more:"More often"}
                  : {hide:"Скрыть",less:"Реже",normal:"Обычно",more:"Чаще"};
 const [reduced,setReduced] = useState(initial.reduced_topics?.join(", ") ?? "");
 const [confirmReset,setConfirmReset] = useState(false);
 const [topics,setTopics] = useState(initial.topics.join(", "));
 const [hiddenTopics,setHiddenTopics] = useState(initial.hidden_topics.join(", "));
 const [words,setWords] = useState(initial.hidden_words.join(", "));
 const [authors,setAuthors] = useState(initial.hidden_authors.join(", "));
 const tags=[...new Set(Array.from((source?.text??"").matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu),x=>x[1].toLowerCase()))];
 const matched=tags.filter(tag=>initial.topics.some(x=>x.replace(/^#/,"").toLowerCase()===tag));
 const reasons:Record<string,string>={
   reduced_topic:en ? "You chose to see this topic less often." : "Вы выбрали «Реже» для одной из тем записи.",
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
 const normalized = (value:string) => [...new Set(terms(value).map(topic))];
 const hide = normalized(hiddenTopics), less = normalized(reduced), more = normalized(topics);
 const level = (tag:string): Level => hide.includes(tag) ? "hide" : less.includes(tag) ? "less" : more.includes(tag) ? "more" : "normal";
 // Keep slider positions stable, including custom topics switched back to normal.
 const [edited,setEdited] = useState<string[]>([]);
 const sliders = [...new Set([...tags,...initial.topics,...(initial.reduced_topics??[]),...initial.hidden_topics,
   ...defaults,...edited,...more,...less,...hide].map(topic).filter(valid))];
 function choose(tag:string, value:Level) {
   const change = (current:string, on:boolean) => [
     ...terms(current).filter(x => topic(x)!==tag), ...(on?[tag]:[])
   ].join(", ");
   setTopics(change(topics,value==="more"));
   setReduced(change(reduced,value==="less"));
   setHiddenTopics(change(hiddenTopics,value==="hide"));
   if(!edited.includes(tag))setEdited(old=>[...old,tag]);
   setSaved(false);
 }
 const author=String(source?.author.id);
 const excluded=terms(authors).includes(author);
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState<unknown>(null);
 const [saved,setSaved] = useState(false);
 async function save(e: Event) {
  e.preventDefault(); if (busy || confirmReset) return; setBusy(true); setError(null); setSaved(false);
  try {
   const ids = terms(authors).map(Number);
   if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error(t("feed.invalid"));
   if ([more,less,hide,ids,terms(words)].some(values => values.length > 100) || ![...more,...less,...hide].every(valid))
     throw new Error(en ? "Up to 100 items per field. Tags may contain 1–64 letters, digits or underscores." :
       "До 100 значений в каждом поле. В теме допустимы от 1 до 64 букв, цифр или подчёркиваний.");
   const prefs: Preferences = { topics: more.filter(tag=>level(tag)==="more"), hidden_topics: hide,
     hidden_words: terms(words), hidden_authors: ids };
   if (supportsLess) prefs.reduced_topics = less.filter(tag=>level(tag)==="less");
   await put("/feed/preferences", prefs);
   setTopics(prefs.topics.join(", ")); setReduced(prefs.reduced_topics?.join(", ")??""); setHiddenTopics(hide.join(", "));
   setSaved(true); onSaved();
  } catch(e) { setError(e); } finally { setBusy(false); }
 }
 async function reset() {
   if (!supportsLess || !confirmReset || busy) return;
   setBusy(true); setSaved(false); setError(null);
   try {
     const response = await post<{reset:boolean}>("/feed/recommendations/reset", { confirm: true });
     if (!response.reset) throw new Error(en ? "Could not reset recommendations." : "Не удалось сбросить рекомендации.");
     setConfirmReset(false);
     setTopics(""); setReduced(""); setEdited([]);
     const stored = await get<Preferences>("/feed/preferences");
     setHiddenTopics(stored.hidden_topics.join(", ")); setWords(stored.hidden_words.join(", ")); setAuthors(stored.hidden_authors.join(", "));
     setSaved(true); onSaved();
   } catch (e) { setError(e); } finally { setBusy(false); }
 }
 return <form class="stack feed-preferences-form" onSubmit={save} onInput={()=>setSaved(false)}>
  {source&&<fieldset disabled={busy}>
    <legend>{t("feed.why")}</legend>
    <p><strong>{reasonText(source.recommendation_reason??"")}</strong></p>
    {factors.length>0&&<ul>{factors.map(text=><li key={text}>{text}</li>)}</ul>}
    <p class="feed-explanation">{explanation[source.recommendation_reason??""]??"Запись доступна в выбранной ленте."} Можно изменить список тем или скрыть автора из рекомендаций.</p>
    <button type="button" class="chip" aria-pressed={excluded} onClick={()=>setAuthors((excluded?terms(authors).filter(x=>x!==author):[...terms(authors),author]).join(", "))}>
      {t(excluded?"feed.restoreAuthor":"feed.hideAuthor")} @{source.author.username}
    </button>
    {tags.map(tag=><div class="row" key={tag}>
      <button type="button" class="chip" aria-pressed={level(tag)==="more"} onClick={()=>choose(tag,level(tag)==="more"?"normal":"more")}>{t("feed.interest")} #{tag}</button>
      <button type="button" class="chip" aria-pressed={level(tag)==="hide"} onClick={()=>choose(tag,level(tag)==="hide"?"normal":"hide")}>{t("feed.exclude")} #{tag}</button>
    </div>)}
  </fieldset>}
  <fieldset disabled={busy} style={{minWidth:0}}>
   <legend>{en?"Topic frequency":"Частота тем"}</legend>
   <p class="hint">{en?"Hidden topics are excluded across feeds. Frequency affects recommendations.":"Скрытые темы исключаются из лент. Частота влияет на рекомендации."}</p>
   <div style={{maxHeight:"32vh",overflow:"auto",padding:"4px"}}>
    {sliders.map(tag=>{
      const current=level(tag);
      return <label key={tag} style={{display:"block",marginBottom:"10px"}}>
        <span style={{display:"flex",gap:"10px",justifyContent:"space-between",alignItems:"baseline"}}>
          <strong style={{overflowWrap:"anywhere"}}>#{tag}</strong><span>{labels[current]}</span>
        </span>
        <input type="range" min={0} max={levels.length-1} step={1} value={levels.indexOf(current)}
          aria-label={"#"+tag} aria-valuetext={labels[current]} style={{accentColor:"var(--malachite)",minHeight:"32px",padding:"0"}}
          onInput={e=>choose(tag,levels[Number(e.currentTarget.value)])}/>
      </label>;
    })}
   </div>
  </fieldset>
  <p class="hint">{t("feed.hint")}</p>
  <label>{t("feed.topics")}<input disabled={busy} value={topics} onInput={e=>setTopics(e.currentTarget.value)}/></label>
  {supportsLess && <label>{en?"Show less often":"Показывать реже"}<input disabled={busy} value={reduced} onInput={e=>setReduced(e.currentTarget.value)}/></label>}
  <label>{t("feed.hidden")}<input disabled={busy} value={hiddenTopics} onInput={e=>setHiddenTopics(e.currentTarget.value)}/></label>
  <label>{t("feed.words")}<input disabled={busy} value={words} onInput={e=>setWords(e.currentTarget.value)}/></label>
  <label>{t("feed.authors")}<input disabled={busy} value={authors} onInput={e=>setAuthors(e.currentTarget.value)}/></label>
  <ErrorLine error={error} />
  <button class="primary" disabled={busy || confirmReset}>{t(busy?"feed.saving":"feed.save")}</button>
  {saved && <p role="status">{t("feed.saved")}</p>}
  {supportsLess && (confirmReset ? <fieldset disabled={busy}>
   <legend>{en?"Start over?":"Начать подбор заново?"}</legend>
   <p>{en?"This clears your interests and Not interested marks. Your feed and Ideas → For you will start fresh. Existing likes, bookmarks, views and filters stay. Unsaved changes will be lost.":
      "Сбросятся интересы и отметки «Не интересно». Лента и «Идеи» → «Для вас» начнут подбор заново. Прежние лайки, закладки, просмотры и фильтры тем, слов и авторов сохранятся. Несохранённые изменения будут отменены."}</p>
   <button class="ghost" type="button" onClick={()=>setConfirmReset(false)}>{en?"Cancel":"Отмена"}</button>
   <button class="primary" type="button" onClick={()=>void reset()}>{en?"Reset":"Сбросить"}</button>
  </fieldset> : <button class="ghost" type="button" disabled={busy} onClick={()=>setConfirmReset(true)}>
   {en?"Reset recommendations":"Сбросить рекомендации"}
  </button>)}
 </form>;
}

export function reasonText(reason:string){
 const keys:Record<string,string>={"По вашим интересам":"feed.match","Похоже на понравившееся":"feed.likes","Новое и популярное":"feed.popular"};
 return keys[reason]?t(keys[reason]):reason;
}
