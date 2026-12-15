import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, patch, fullName } from "./api.js";
import { useMe, setMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { ProfileCover } from "./profilecover.js";
import { AvatarUpload } from "./uploads.js";
const field = (key, label, options, long = false) => ({ key, label, options, long });
const attitude = ["Резко отрицательное", "Отрицательное", "Нейтральное", "Компромиссное", "Положительное"];
const labels = { personal: "Личные данные", profile: "Профиль", contacts: "Контакты", interests: "Интересы", education: "Образование", career: "Карьера", military: "Военная служба", beliefs: "Жизненная позиция", relatives: "Родственники" };
const fields = {
    profile: [field("summary", "Краткая информация", undefined, true), field("gender", "Пол", ["Мужской", "Женский"]), field("birth_date", "Дата рождения в профиле"), field("family_status", "Семейное положение", ["Не женат / не замужем", "В отношениях", "Помолвлен(а)", "Женат / замужем", "Всё сложно", "В активном поиске", "Влюблён(а)"]), field("hometown", "Родной город"), field("languages", "Владение языками")],
    contacts: [field("country", "Страна"), field("region", "Регион"), field("city", "Город"), field("address", "Адрес"), field("phone", "Мобильный телефон"), field("additional_phone", "Дополнительный телефон"), field("website", "Личный сайт")],
    interests: [field("activities", "Деятельность", undefined, true), field("interests", "Интересы", undefined, true), field("music", "Любимая музыка", undefined, true), field("films", "Любимые фильмы", undefined, true), field("shows", "Любимые телешоу", undefined, true), field("books", "Любимые книги", undefined, true), field("games", "Любимые игры", undefined, true), field("quotes", "Любимые цитаты", undefined, true), field("about", "О себе", undefined, true)],
    education: [field("kind", "Уровень образования", ["Среднее и дополнительное", "Высшее"]), field("name", "Учебное заведение"), field("city", "Город"), field("start_year", "Год начала обучения"), field("end_year", "Год окончания обучения"), field("graduation_year", "Год выпуска"), field("specialization", "Специализация"), field("class", "Класс / группа")],
    career: [field("name", "Место работы"), field("city", "Город"), field("position", "Должность"), field("start_year", "Год начала работы"), field("end_year", "Год окончания работы")],
    military: [field("country", "Страна"), field("name", "Воинская часть"), field("start_year", "Год начала службы"), field("end_year", "Год окончания службы")],
    relatives: [field("relation", "Родство", ["Дедушка / бабушка", "Родитель", "Брат / сестра", "Ребёнок", "Внук / внучка", "Другое"]), field("name", "Имя родственника")],
    beliefs: [field("politics", "Политические предпочтения", ["Не интересуюсь", "Консервативные", "Умеренные", "Либеральные", "Социалистические", "Другие"]), field("worldview", "Мировоззрение"), field("life_priority", "Главное в жизни", ["Семья и дети", "Карьера и деньги", "Развлечения и отдых", "Наука и исследования", "Совершенствование мира", "Саморазвитие", "Красота и искусство", "Слава и влияние"]), field("people_priority", "Главное в людях", ["Ум и креативность", "Доброта и честность", "Красота и здоровье", "Власть и богатство", "Смелость и упорство", "Юмор и жизнелюбие"]), field("smoking", "Отношение к курению", attitude), field("alcohol", "Отношение к алкоголю", attitude), field("inspiration", "Вдохновляют")]
};
const listSections = ["education", "career", "military", "relatives"];
function blank(section) { return { section, fields: {}, items: [], visibility: "only_me", revision: 0 }; }
function Input({ f, value, change }) {
    const year = f.key.endsWith("_year");
    return h("label", { class: "pe-field" },
        h("span", null, f.label),
        f.options ? h("select", { "aria-label": f.label, value: value, onChange: e => change(e.currentTarget.value) },
            h("option", { value: "" }, "\u041D\u0435 \u0432\u044B\u0431\u0440\u0430\u043D\u043E"),
            !f.options.includes(value) && value && h("option", null, value),
            f.options.map(v => h("option", null, v))) : f.long ? h("textarea", { "aria-label": f.label, rows: 4, maxLength: 2000, value: value, onInput: e => change(e.currentTarget.value) }) : h("input", { "aria-label": f.label, required: f.key === "name", type: year ? "number" : f.key === "birth_date" ? "date" : f.key === "website" ? "url" : f.key.includes("phone") ? "tel" : "text", min: year ? 1900 : undefined, max: year ? new Date().getFullYear() + 10 : undefined, maxLength: 2000, placeholder: f.key === "languages" ? "Русский, English…" : year ? "Не указан" : "", value: value, onInput: e => change(e.currentTarget.value) }));
}
function Visibility({ value, change }) { return h("label", { class: "pe-field pe-visibility" },
    h("span", null, "\u041A\u0442\u043E \u0432\u0438\u0434\u0438\u0442 \u044D\u0442\u043E\u0442 \u0440\u0430\u0437\u0434\u0435\u043B"),
    h("select", { "aria-label": "\u041A\u0442\u043E \u0432\u0438\u0434\u0438\u0442 \u044D\u0442\u043E\u0442 \u0440\u0430\u0437\u0434\u0435\u043B", value: value, onChange: e => change(e.currentTarget.value) },
        h("option", { value: "only_me" }, "\u0422\u043E\u043B\u044C\u043A\u043E \u044F"),
        h("option", { value: "friends" }, "\u0414\u0440\u0443\u0437\u044C\u044F"),
        h("option", { value: "everyone" }, "\u0412\u0441\u0435, \u043A\u043E\u043C\u0443 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u043F\u0440\u043E\u0444\u0438\u043B\u044C"))); }
export function ProfileEditor() {
    const me = useMe();
    const load = useLoad(() => get("/users/me/profile-sections"), []);
    const requested = new URLSearchParams(location.search).get("section") ?? "profile";
    const [tab, setTab] = useState(labels[requested] && requested !== "relatives" ? requested : "profile");
    useEffect(() => { const protect = (e) => { if (document.querySelector('[data-profile-dirty="true"]')) {
        e.preventDefault();
        e.returnValue = "";
    } }; window.addEventListener("beforeunload", protect); return () => window.removeEventListener("beforeunload", protect); }, []);
    function select(t) { if (tab === t)
        return; if (document.querySelector('[data-profile-dirty="true"]') && !confirm("Несохранённые изменения будут потеряны. Перейти?"))
        return; load.reload(); setTab(t); history.replaceState(null, "", `?section=${t}`); }
    const section = (key) => { const data = load.data?.items.find(x => x.section === key) ?? blank(key); return listSections.includes(key) ? h(EntryList, { key: `${key}:${data.revision}`, data: data, reload: load.reload }) : h(SectionForm, { key: `${key}:${data.revision}`, data: data, reload: load.reload }); };
    return h("div", { class: "community-admin profile-editor" },
        h("main", { class: "cm-main" },
            h(ErrorLine, { error: load.error }),
            !load.data && !load.error ? h(Loading, null) : tab === "personal" ? h(Personal, null) : h(Fragment, null,
                tab === "profile" && h("section", { class: "cm-card pe-identity" },
                    h("h1", null, "\u041F\u0440\u043E\u0444\u0438\u043B\u044C"),
                    h(ProfileCover, { id: me.id, self: true }),
                    h("div", { class: "pe-profile-heading" },
                        h(AvatarUpload, { user: me, onSaved: () => get("/users/me").then(setMe) }),
                        h("strong", null, fullName(me)),
                        h("button", { onClick: () => select("personal") }, "\u041B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435")),
                    h("p", { class: "pe-username" },
                        "\u0410\u0434\u0440\u0435\u0441 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B ",
                        h("a", { href: `/u/${me.username}` },
                            "@",
                            me.username))),
                section(tab),
                tab === "profile" && section("relatives"))),
        h("aside", { class: "cm-sidebar" },
            h("div", { class: "cm-card" },
                h("nav", { "aria-label": "\u0420\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435 \u043F\u0440\u043E\u0444\u0438\u043B\u044F" }, Object.entries(labels).filter(([k]) => k !== "relatives").map(([k, title]) => h("button", { class: tab === k ? "selected" : "", "aria-current": tab === k ? "page" : undefined, onClick: () => select(k) },
                    title,
                    k === "personal" && h("small", null, "\u0418\u043C\u044F \u0438 \u0444\u0430\u043C\u0438\u043B\u0438\u044F")))),
                h("a", { class: "pe-return", href: `/u/${me.username}` }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u043C\u043E\u0435\u0439 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435"))));
}
function SectionForm({ data, reload }) {
    const [v, setV] = useState(data), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null), [saved, setSaved] = useState(false);
    return h("section", { class: "cm-card" },
        h("h1", null, labels[v.section]),
        h("form", { class: "pe-form", "data-profile-dirty": dirty, onSubmit: async (e) => { e.preventDefault(); setBusy(true); setError(null); try {
                setV(await put(`/users/me/profile-sections/${v.section}`, v));
                setDirty(false);
                setSaved(true);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("fieldset", { disabled: busy },
                fields[v.section].map(f => h(Input, { f: f, value: v.fields[f.key] ?? "", change: value => { setV({ ...v, fields: { ...v.fields, [f.key]: value } }); setDirty(true); setSaved(false); } })),
                h(Visibility, { value: v.visibility, change: visibility => { setV({ ...v, visibility }); setDirty(true); setSaved(false); } })),
            h(ErrorLine, { error: error }),
            h("footer", null,
                h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
                saved && h("span", { role: "status" }, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B"),
                error && h("button", { type: "button", onClick: () => { if (confirm("Загрузить сохранённые данные и сбросить правки?")) {
                        setDirty(false);
                        reload();
                    } } }, "\u041F\u0435\u0440\u0435\u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0434\u0430\u043D\u043D\u044B\u0435"))));
}
function EntryList({ data, reload }) {
    const [v, setV] = useState(data), [item, setItem] = useState({}), [index, setIndex] = useState(-1), [dirty, setDirty] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null), [level, setLevel] = useState("Среднее и дополнительное"), [saved, setSaved] = useState(false);
    const dialog = useRef(null);
    function open(i) { setError(null); setIndex(i); setItem(i < 0 ? { ...(v.section === "education" ? { kind: level } : {}) } : { ...v.items[i] }); dialog.current?.showModal(); }
    async function persist(items) { setBusy(true); setError(null); try {
        const next = await put(`/users/me/profile-sections/${v.section}`, { ...v, items });
        setV(next);
        setDirty(false);
        setSaved(true);
        dialog.current?.close();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "cm-card pe-list", "data-profile-dirty": dirty },
        h("header", null,
            h("h1", null, labels[v.section]),
            h("button", { class: "primary", disabled: busy || v.items.length >= 30, onClick: () => open(-1) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C")),
        v.section === "education" && h("nav", { class: "cm-tabs" }, ["Среднее и дополнительное", "Высшее"].map(l => h("button", { "aria-pressed": l === level, onClick: () => setLevel(l) },
            l,
            " \u043E\u0431\u0440\u0430\u0437\u043E\u0432\u0430\u043D\u0438\u0435"))),
        v.items.map((entry, i) => v.section === "education" && (entry.kind || "Среднее и дополнительное") !== level ? null : h("article", { class: "pe-entry" },
            h("div", null,
                h("strong", null, entry.name),
                h("p", null, [entry.relation, entry.country, entry.city, entry.position, entry.specialization, entry.class].filter(Boolean).join(" · ")),
                (entry.start_year || entry.end_year) && h("small", null,
                    entry.start_year || "…",
                    " \u2014 ",
                    entry.end_year || "по настоящее время")),
            h("div", { class: "cm-actions" },
                h("button", { disabled: busy, onClick: () => open(i) }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C"),
                h("button", { disabled: busy, onClick: () => { if (confirm("Удалить эту запись?"))
                        void persist(v.items.filter((_, j) => i !== j)); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C")))),
        !v.items.some(e => v.section !== "education" || (e.kind || "Среднее и дополнительное") === level) && h("p", { class: "cm-empty" }, "\u0417\u0430\u043F\u0438\u0441\u0435\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        h(Visibility, { value: v.visibility, change: visibility => { setV({ ...v, visibility }); setDirty(true); setSaved(false); } }),
        h(ErrorLine, { error: error }),
        h("footer", null,
            h("button", { class: "primary", disabled: busy, onClick: () => persist(v.items) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0432\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u044C"),
            saved && h("span", { role: "status" }, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B"),
            error && h("button", { onClick: () => { if (confirm("Сбросить правки и обновить список?")) {
                    setDirty(false);
                    reload();
                } } }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A")),
        h("dialog", { class: "pe-dialog", ref: dialog, "aria-label": `Запись: ${labels[v.section]}`, onCancel: e => { if (busy)
                e.preventDefault(); } },
            h("form", { class: "pe-form", onSubmit: e => { e.preventDefault(); void persist(index < 0 ? [...v.items, item] : v.items.map((x, i) => i === index ? item : x)); } },
                h("header", null,
                    h("h2", null,
                        index < 0 ? "Добавить" : "Редактировать",
                        ": ",
                        labels[v.section].toLowerCase()),
                    h("button", { type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E", disabled: busy, onClick: () => dialog.current?.close() }, "\u00D7")),
                h("fieldset", { disabled: busy }, fields[v.section].map(f => h(Input, { f: f, value: item[f.key] ?? "", change: value => setItem({ ...item, [f.key]: value }) }))),
                h(ErrorLine, { error: error }),
                h("footer", null,
                    h("button", { type: "button", disabled: busy, onClick: () => dialog.current?.close() }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
                    h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C")))));
}
function Personal() { const me = useMe(); const [first, setFirst] = useState(me.first_name), [last, setLast] = useState(me.last_name), [error, setError] = useState(null), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false), [saved, setSaved] = useState(false); return h("section", { class: "cm-card" },
    h("h1", null, "\u041B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435"),
    h("form", { class: "pe-form", "data-profile-dirty": dirty, onSubmit: async (e) => { e.preventDefault(); setBusy(true); try {
            setMe(await patch("/users/me", { first_name: first, last_name: last }));
            setDirty(false);
            setSaved(true);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        } } },
        h("label", { class: "pe-field" },
            h("span", null, "\u0418\u043C\u044F"),
            h("input", { required: true, maxLength: 64, value: first, onInput: e => { setFirst(e.currentTarget.value); setDirty(true); } })),
        h("label", { class: "pe-field" },
            h("span", null, "\u0424\u0430\u043C\u0438\u043B\u0438\u044F"),
            h("input", { maxLength: 64, value: last, onInput: e => { setLast(e.currentTarget.value); setDirty(true); } })),
        h(ErrorLine, { error: error }),
        h("footer", null,
            h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
            saved && h("span", { role: "status" }, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B")))); }
export function ExtendedProfileInfo({ id }) {
    const load = useLoad(() => get(`/users/${id}/profile-sections`), [id]);
    return h("div", { class: "extended-profile-info" },
        h(ErrorLine, { error: load.error }),
        load.data?.items.map(s => h("section", null,
            h("h3", null, labels[s.section]),
            h("dl", null, Object.entries(s.fields).filter(([, v]) => !!v).map(([k, v]) => h(Fragment, null,
                h("dt", null, fields[s.section]?.find(f => f.key === k)?.label ?? k),
                h("dd", null, k === "website" ? h("a", { href: v, target: "_blank", rel: "noopener noreferrer" }, v) : v)))),
            s.items.map(e => h("p", null, fields[s.section]?.filter(f => e[f.key]).map(f => `${f.label}: ${e[f.key]}`).join(" · "))))));
}
