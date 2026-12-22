import { tr, useLocale } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
// iOS does not expose beforeinstallprompt. Keep the user in control of installation.
export function InstallSocialNet() {
    useLocale();
    const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!apple || navigator.standalone ||
        matchMedia("(display-mode: standalone)").matches)
        return null;
    return h("details", { class: "settings-install" },
        h("summary", null, tr("SocialNet на экране «Домой»")),
        h("ol", null,
            h("li", null,
                tr("Откройте"),
                " ",
                h("a", { href: "/" }, tr("главную страницу SocialNet")),
                " ",
                tr("в Safari.")),
            h("li", null, tr("В меню «Поделиться» выберите «На экран „Домой“».")),
            h("li", null, tr("Если есть переключатель «Открывать как веб-приложение», включите его и нажмите «Добавить»."))),
        h("small", null, tr("С ярлыка откроется веб-версия. Может понадобиться повторный вход.")));
}
