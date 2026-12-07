import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

interface Preferences { topics: string[]; hidden_topics: string[]; hidden_words: string[]; hidden_authors: number[] }
const terms = (s: string) => s.split(",").map(x => x.trim()).filter(Boolean);

export function FeedPreferences({ onSaved }: { onSaved: () => void }) {
 const data = useLoad(() => get<Preferences>("/feed/preferences"), []);
 if (data.error) return <ErrorLine error={data.error} />;
 if (!data.data) return <Loading />;
 return <PreferenceForm initial={data.data} onSaved={onSaved} />;
}

function PreferenceForm({ initial, onSaved }: { initial: Preferences; onSaved: () => void }) {
 const [topics,setTopics] = useState(initial.topics.join(", "));
 const [hiddenTopics,setHiddenTopics] = useState(initial.hidden_topics.join(", "));
 const [words,setWords] = useState(initial.hidden_words.join(", "));
 const [authors,setAuthors] = useState(initial.hidden_authors.join(", "));
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState<unknown>(null);
 const [saved,setSaved] = useState(false);
 async function save(e: Event) {
  e.preventDefault(); setBusy(true); setError(null); setSaved(false);
  try {
   const ids = terms(authors).map(Number);
   if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) throw new Error("Укажите положительные числовые ID авторов");
   await put("/feed/preferences", { topics: terms(topics), hidden_topics: terms(hiddenTopics), hidden_words: terms(words), hidden_authors: ids });
   setSaved(true); onSaved();
  } catch(e) { setError(e); } finally { setBusy(false); }
 }
 return <form class="stack feed-preferences-form" onSubmit={save}>
  <p class="hint">Настройки сохраняются в аккаунте и применяются ко всем четырём лентам. В каждом поле — до 100 значений через запятую.</p>
  <label>Интересы и хештеги<input value={topics} onInput={e=>setTopics(e.currentTarget.value)} placeholder="музыка, путешествия" /><span class="hint">Лента «По интересам» показывает доступные вам записи с этими хештегами.</span></label>
  <label>Скрытые темы<input value={hiddenTopics} onInput={e=>setHiddenTopics(e.currentTarget.value)} /></label>
  <label>Скрытые слова и фразы<input value={words} onInput={e=>setWords(e.currentTarget.value)} /></label>
  <label>Скрытые авторы (ID)<input value={authors} onInput={e=>setAuthors(e.currentTarget.value)} /></label>
  <ErrorLine error={error} />
  <button class="primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить настройки"}</button>
  {saved && <p role="status">Настройки сохранены</p>}
 </form>;
}
