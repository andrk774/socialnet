import { h } from "../vendor/preact/index.js";
import { questions } from "./helpcenter.js";

// Local web release identifier. Keep it visible before submitting a report.
export const webBuild = "SocialNet Web 2026.12.27.1";

export function contextFor(form: HTMLFormElement) {
  const fields = new FormData(form);
  const link = String(fields.get("context_link") || "").trim();
  if (link) {
    const parsed = new URL(link);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash || /[?#\\\s]/.test(link)) {
      throw new Error("Укажите публичную HTTPS-ссылку без логина, параметров и фрагмента.");
    }
  }
  return { build:webBuild, article:String(fields.get("context_article") || ""), link };
}

export function SupportContext({article}:{article:string}) {
  const current = questions.find(item => item.id === article);
  return <fieldset class="stack" style={{minWidth:0}}>
    <legend>Сведения для поддержки</legend>
    <small>Версия приложения · {webBuild}</small>
    {current && <div><label><input type="checkbox" name="context_article" value={current.id} defaultChecked/> Приложить статью </label>
      <a href={"/help?article="+current.id} target="_blank" rel="noopener noreferrer">{current.id} · {current.q}</a></div>}
    <label>Публичная ссылка (по желанию)
      <input name="context_link" type="url" maxLength={500} placeholder="https://example.org/page"/>
    </label>
    <small>Укажите только открытый адрес без параметров. Не добавляйте секретные ссылки, пароли и коды.</small>
  </fieldset>;
}
