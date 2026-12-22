import {tr,useLocale} from "./i18n.js";
import { h } from "../vendor/preact/index.js";

// iOS does not expose beforeinstallprompt. Keep the user in control of installation.
export function InstallSocialNet() {
  useLocale();
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!apple || (navigator as Navigator & {standalone?:boolean}).standalone ||
      matchMedia("(display-mode: standalone)").matches) return null;
  return <details class="settings-install">
    <summary>{tr("SocialNet на экране «Домой»")}</summary>
    <ol>
      <li>{tr("Откройте")} <a href="/">{tr("главную страницу SocialNet")}</a> {tr("в Safari.")}</li>
      <li>{tr("В меню «Поделиться» выберите «На экран „Домой“».")}</li>
      <li>{tr("Если есть переключатель «Открывать как веб-приложение», включите его и нажмите «Добавить».")}</li>
    </ol>
    <small>{tr("С ярлыка откроется веб-версия. Может понадобиться повторный вход.")}</small>
  </details>;
}
