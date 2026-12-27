import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
const validNow = (t) => t.demo && !!t.version && !!t.restriction &&
    Date.parse(t.starts_at) <= Date.now() && Date.now() < Date.parse(t.ends_at);
const utc = (s) => new Date(s).toLocaleString("ru-RU", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC"
});
function Summary({ terms }) {
    return h("div", { class: "promo-terms", "data-version": terms.version },
        terms.amount != null && Number.isSafeInteger(terms.amount) && terms.amount > 0
            ? h("h2", null,
                "\u041F\u0440\u0438\u043C\u0435\u0440 \u043D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u044F \u00B7 ",
                terms.amount.toLocaleString("ru-RU"),
                " \u043C\u043E\u043D\u0435\u0442")
            : h("p", null, "\u0421\u0443\u043C\u043C\u0430 \u043D\u0435 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u0435\u043D\u0430. \u0414\u043B\u044F \u0440\u0430\u0441\u0447\u0451\u0442\u0430 \u043D\u0443\u0436\u043D\u0430 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u0430\u044F \u043F\u043E\u0447\u0442\u0430."),
        h("p", null,
            "\u0421 ",
            utc(terms.starts_at),
            " \u0434\u043E ",
            utc(terms.ends_at),
            " UTC. \u0412\u0440\u0435\u043C\u044F \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0432 \u043F\u0435\u0440\u0438\u043E\u0434 \u043D\u0435 \u0432\u0445\u043E\u0434\u0438\u0442."),
        h("p", null, terms.restriction),
        h("small", null,
            "\u0412\u0435\u0440\u0441\u0438\u044F \u0443\u0441\u043B\u043E\u0432\u0438\u0439 \u00B7 ",
            terms.version));
}
export function CoinPromotion() {
    const [terms, setTerms] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [step, setStep] = useState("offer");
    const [reload, setReload] = useState(0);
    useEffect(() => {
        let active = true;
        get("/coin-promotion").then(t => {
            if (!active)
                return;
            if (validNow(t))
                setTerms(t);
            else
                setError(new Error("Условия устарели. Обновите страницу акции."));
        }, e => { if (active)
            setError(e); });
        return () => { active = false; };
    }, [reload]);
    useEffect(() => {
        if (!terms)
            return;
        const check = () => { if (!validNow(terms)) {
            setTerms(null);
            setError(new Error("Период закончился. Обновите условия."));
        } };
        const timer = window.setTimeout(check, Math.max(1, Date.parse(terms.ends_at) - Date.now() + 1));
        document.addEventListener("visibilitychange", check);
        return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", check); };
    }, [terms]);
    async function verify() {
        if (!terms || busy)
            return;
        setBusy(true);
        try {
            const fresh = await post("/coin-promotion/preview", { version: terms.version });
            if (!validNow(fresh) || fresh.version !== terms.version || fresh.amount !== terms.amount ||
                fresh.starts_at !== terms.starts_at || fresh.ends_at !== terms.ends_at || fresh.restriction !== terms.restriction)
                throw new Error("Условия изменились. Проверьте их перед подтверждением.");
            setTerms(fresh);
            setStep(step === "offer" ? "review" : "done");
        }
        catch (e) {
            setTerms(null);
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("article", { class: "discover-detail", "aria-label": "\u0414\u0435\u043C\u043E\u043D\u0441\u0442\u0440\u0430\u0446\u0438\u043E\u043D\u043D\u0430\u044F \u0430\u043A\u0446\u0438\u044F" },
        h("span", { class: "discover-pill" }, "\u0414\u0435\u043C\u043E \u00B7 \u0431\u0435\u0437 \u0441\u043F\u0438\u0441\u0430\u043D\u0438\u0439 \u0438 \u043D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u0439"),
        h("h2", null, step === "offer" ? "Условия для вашего профиля" : step === "review" ? "Подтверждение условий" : "Демонстрация завершена"),
        h("p", null, "\u042D\u0442\u043E \u0443\u0447\u0435\u0431\u043D\u044B\u0439 \u043F\u0440\u0438\u043C\u0435\u0440. \u0412\u044B \u043D\u0435 \u0443\u0447\u0430\u0441\u0442\u0432\u0443\u0435\u0442\u0435 \u0432 \u0440\u0435\u0430\u043B\u044C\u043D\u043E\u0439 \u0430\u043A\u0446\u0438\u0438. \u0411\u0430\u043B\u0430\u043D\u0441 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0430 \u0438 \u0431\u043E\u043D\u0443\u0441\u043D\u044B\u0435 \u0431\u0430\u043B\u043B\u044B \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u043F\u0440\u0435\u0436\u043D\u0438\u043C\u0438."),
        h(ErrorLine, { error: error }),
        !terms && !error && h(Loading, null),
        terms && validNow(terms) && h(Summary, { terms: terms }),
        h("div", { class: "discover-actions" },
            terms && validNow(terms) && Number.isSafeInteger(terms.amount) && (terms.amount ?? 0) > 0 && step !== "done" &&
                h("button", { class: "primary", disabled: busy, onClick: verify }, busy ? "Проверяем условия…" : step === "offer" ? "К подтверждению" : "Подтвердить демо"),
            step === "review" && terms && h("button", { disabled: busy, onClick: () => setStep("offer") }, "\u041D\u0430\u0437\u0430\u0434"),
            (!terms && !!error || terms?.amount == null && !!terms || step === "done") &&
                h("button", { disabled: busy, onClick: () => { setTerms(null); setError(null); setStep("offer"); setReload(v => v + 1); } }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0443\u0441\u043B\u043E\u0432\u0438\u044F")),
        h("a", { href: "/loyalty" }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u0431\u043E\u043D\u0443\u0441\u0430\u043C"));
}
