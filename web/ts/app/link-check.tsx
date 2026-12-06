import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { checkLink } from "./link-safety.js";

export function LinkCheckPage() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const update = () => setHash(location.hash); window.addEventListener("hashchange", update); return () => window.removeEventListener("hashchange", update); }, []);
  let raw = "";
  try { raw = decodeURIComponent(hash.slice(1)); } catch { /* rejected below */ }
  const result = checkLink(raw);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [hash]);
  return <main class="link-check" id="main">
    <a class="link-check-brand" href="/">SocialNet</a>
    <section class="link-check-card" aria-labelledby="link-check-title">
      <span class="link-check-icon" aria-hidden="true">↗</span>
      <p class="link-check-eyebrow">ПРОВЕРКА ССЫЛКИ</p>
      <h1 ref={heading} tabIndex={-1} id="link-check-title">{result.blocked ? "Переход заблокирован" : "Вы переходите на другой сайт"}</h1>
      {result.host && <div class="link-check-address"><small>Адрес сайта</small><strong dir="ltr">{result.host}</strong><details><summary>Полная ссылка</summary><code dir="ltr">{result.url}</code></details></div>}
      {result.reasons.length > 0 && <ul class="link-check-warnings">{result.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
      {!result.blocked && <p>Проверен формат адреса. Содержимое сайта и дальнейшие перенаправления не проверены. Не вводите пароль Mango ID на незнакомом сайте.</p>}
      <div class="link-check-actions"><a class="link-check-back" href="/">Остаться в SocialNet</a>{!result.blocked && <a class="primary" href={result.url} data-link-approved="true" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Перейти на сайт ↗</a>}</div>
      <p class="link-check-footnote">Проверка выполняется на вашем устройстве. До нажатия «Перейти» сайт не открывается.</p>
    </section>
  </main>;
}
