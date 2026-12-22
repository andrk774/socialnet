import { h } from "../vendor/preact/index.js";

// iOS does not expose beforeinstallprompt. Keep the user in control of installation.
export function InstallSocialNet() {
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!apple || (navigator as Navigator & {standalone?:boolean}).standalone ||
      matchMedia("(display-mode: standalone)").matches) return null;
  return <details class="settings-install">
    <summary>SocialNet на экране «Домой»</summary>
    <ol>
      <li>Откройте <a href="/">главную страницу SocialNet</a> в Safari.</li>
      <li>В меню «Поделиться» выберите «На экран „Домой“».</li>
      <li>Если есть переключатель «Открывать как веб-приложение», включите его и нажмите «Добавить».</li>
    </ol>
    <small>С ярлыка откроется веб-версия. Может понадобиться повторный вход.</small>
  </details>;
}
