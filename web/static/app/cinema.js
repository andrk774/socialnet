import { h } from "../vendor/preact/index.js";
// Editorial entries only. Artwork is local, and the studio URL is used only
// as a link. Never infer a video's origin from its author or its language.
const regions = {
    ru: ["Россия", "Russia", "Российское кино", "Russian cinema"],
    jp: ["Япония", "Japan", "Японское кино", "Japanese cinema"],
    us: ["США", "USA", "Американское кино", "American cinema"],
    all: ["Все страны", "All countries", "Кино разных стран", "World cinema"]
};
const studios = {
    ru: { name: ["Мосфильм", "Mosfilm"], url: "https://www.mosfilm.ru/cinema/films/", lang: "ru" },
    jp: { name: ["Studio Ghibli", "Studio Ghibli"], url: "https://www.ghibli.jp/works/", lang: "ja" },
    us: { name: ["Pixar", "Pixar"], url: "https://www.pixar.com/", lang: "en" },
};
export const films = [
    {
        country: "ru", page: "khitrovka-znak-chetyryekh/", year: 2023, scene: "lantern",
        title: ["Хитровка. Знак четырёх", "Khitrovka. The Sign of Four"],
        director: ["Карен Шахназаров", "Karen Shakhnazarov"],
        synopsis: ["Станиславский и Гиляровский расследуют убийство в Москве начала XX века.",
            "A theatre director and a journalist investigate a murder in Moscow in 1902."]
    },
    {
        country: "ru", page: "u-samogo-belogo-morya/", year: 2021, scene: "waves",
        title: ["У самого Белого моря", "By the White Sea"],
        director: ["Александр Зачиняев", "Alexander Zachinyaev"],
        synopsis: ["Саня отправляется на остров в Белом море, где когда-то погиб его отец.",
            "A boy sets off for an island in the White Sea, where his father once drowned."]
    },
    {
        country: "ru", page: "sdaetsya-dom-so-vsemi-neudobstvami/", year: 2016, scene: "house",
        title: ["Сдаётся дом со всеми неудобствами", "A House for Rent with All the Inconveniences"],
        director: ["Вера Сторожева", "Vera Storozheva"],
        synopsis: ["Несколько семей приезжают на отдых и узнают, что сняли один и тот же дом у моря.",
            "Several families arrive for a seaside holiday, only to discover they rented the same house."]
    },
    {
        country: "ru", page: "vladivostok/", year: 2021, scene: "bridge",
        title: ["Владивосток", "Vladivostok"],
        director: ["Антон Борматов", "Anton Bormatov"],
        synopsis: ["Виктор ищет в портовом городе старого друга, который мог бы помочь ему бежать.",
            "In the port of Vladivostok, Viktor looks for an old friend who might help him escape."]
    },
    {
        country: "ru", page: "anna-karenina-istoriya-vronskogo/", year: 2017, scene: "rails",
        title: ["Анна Каренина. История Вронского", "Anna Karenina. Vronsky’s Story"],
        director: ["Карен Шахназаров", "Karen Shakhnazarov"],
        synopsis: ["В военном госпитале Сергей Каренин наконец может спросить Вронского о судьбе матери.",
            "A meeting in a military hospital gives Sergei Karenin a chance to ask Vronsky about his mother."]
    },
    {
        country: "ru", page: "kitayskiy-serviz/", year: 1999, scene: "boat",
        title: ["Китайский сервиз", "Chinese Tea Set"],
        director: ["Виталий Москаленко", "Vitaly Moskalenko"],
        synopsis: ["На волжском пароходе разгорается карточная партия с участием шулеров и купца.",
            "Card sharps and a merchant sit down to a high-stakes game aboard a Volga steamer."]
    },
    {
        country: "jp", page: "chihiro/", year: 2001, scene: "water",
        title: ["Унесённые призраками", "Spirited Away"],
        director: ["Хаяо Миядзаки", "Hayao Miyazaki"],
        synopsis: ["Девочке предстоит найти дорогу домой из мира духов и спасти родителей.",
            "A young girl must rescue her parents and find a way home from the spirit world."]
    },
    {
        country: "jp", page: "totoro/", year: 1988, scene: "forest",
        title: ["Мой сосед Тоторо", "My Neighbor Totoro"],
        director: ["Хаяо Миядзаки", "Hayao Miyazaki"],
        synopsis: ["Две сестры переезжают в деревню и знакомятся с обитателями соседнего леса.",
            "Two sisters move to the countryside and meet the inhabitants of a nearby forest."]
    },
    {
        country: "us", page: "wall-e", year: 2008, scene: "orbit",
        title: ["ВАЛЛ·И", "WALL·E"],
        director: ["Эндрю Стэнтон", "Andrew Stanton"],
        synopsis: ["Одинокий робот на заброшенной Земле делает находку, которая меняет будущее людей.",
            "A lonely robot on an abandoned Earth makes a discovery that could change humanity’s future."]
    },
    {
        country: "us", page: "ratatouille", year: 2007, scene: "paris",
        title: ["Рататуй", "Ratatouille"],
        director: ["Брэд Бёрд", "Brad Bird"],
        synopsis: ["На кухне парижского ресторана начинающий повар обретает неожиданного наставника.",
            "A novice cook finds an unlikely mentor in the kitchen of a Paris restaurant."]
    }
];
// Small decorative prints. No official posters, remote images or player embeds.
const scenes = {
    lantern: ["#303357", "#ec9d68", "#151a32", "M0 103V72l14-10 14 10v10h15V59H32l-5-27 17-13 17 13-5 27H46v23h15V61l10-8 9 8v43ZM31 35l4 21h18l4-21z"],
    waves: ["#368298", "#fae7be", "#0d475a", "M0 60q12-9 24 0t24 0t24 0l8-4v10q-12 9-24 0t-24 0t-24 0l-8 4zM0 79q12-9 24 0t24 0t24 0l8-4v10q-12 9-24 0t-24 0t-24 0l-8 4zM0 98q12-9 24 0t24 0t24 0l8-4v12H0Z"],
    house: ["#dc8357", "#ffdfa1", "#753947", "M0 104V76h15V57H7l33-25 33 25h-8v19h15v28ZM29 62v23h22V62Z"],
    bridge: ["#5369a0", "#efa690", "#182b51", "M0 70 24 24h4L70 70h10v5H0ZM4 70h20V30ZM28 70h36L28 32ZM24 75h4v20h-4ZM0 96h80v8H0Z"],
    rails: ["#8c4255", "#ffd7ae", "#341c37", "M37 50 0 92v12h11l28-54ZM43 50l37 42v12H69L41 50ZM24 74h32l4 5H20ZM34 59h12l3 3H31ZM12 94h56l7 7H5Z"],
    boat: ["#298787", "#ffdb90", "#14424f", "M0 85h80v19H0ZM6 69h68L62 82H18ZM19 66V52h42v14ZM47 50V29h7v21ZM23 56v6h7v-6ZM36 56v6h7v-6ZM49 56v6h7v-6Z"],
    water: ["#b94246", "#ffe8b9", "#552842", "M0 79l10-11Q40 36 70 68l10 11v7L68 74Q40 46 12 74L0 86ZM10 67h4v24h-4ZM66 67h4v24h-4ZM0 93h80v11H0Z"],
    forest: ["#50856a", "#ece9b2", "#153f3d", "M0 104V61l12-30 16 51L50 24l17 54 13-26v52Z"],
    orbit: ["#2d3668", "#f1b772", "#151a37", "M0 82Q35 48 80 74v30H0ZM9 25l2-6 2 6 5 2-5 2-2 6-2-6-5-2ZM60 10h3v3h-3ZM29 51h3v3h-3Z"],
    paris: ["#745494", "#faca9d", "#2c234f", "M0 104V77h11v-9h10v15h9Q40 60 43 22h3q3 39 13 61h9V66h12v38ZM37 85q7-17 15 0ZM32 60h25v4H32Z"]
};
function Print({ scene }) {
    const [sky, sun, ink, path] = scenes[scene];
    return h("svg", { class: "cinema-print", viewBox: "0 0 80 104", "aria-hidden": "true", focusable: "false" },
        h("rect", { width: "80", height: "104", fill: sky }),
        h("circle", { cx: scene === "lantern" ? 44 : 52, cy: scene === "lantern" ? 43 : 33, r: "20", fill: sun }),
        h("path", { fill: ink, "fill-rule": "evenodd", d: path }));
}
export function Cinema({ country, english }) {
    const region = country === "jp" || country === "us" || country === "all" ? country : "ru";
    const lang = english ? 1 : 0;
    const selection = films.filter(f => region === "all" || f.country === region);
    return h("section", { class: "sn-cinema", "aria-labelledby": "cinema-heading" },
        h("h2", { id: "cinema-heading", "aria-live": "polite" },
            regions[region][lang + 2],
            " ",
            h("span", null, selection.length)),
        h("nav", { class: "cinema-filter", "aria-label": english ? "Country of production" : "Страна производства" }, ["all", "ru", "jp", "us"].map(id => h("a", { key: id, href: id === "ru" ? "/videos?cinema=1" : "/videos?cinema=1&country=" + id, "aria-current": region === id ? "page" : undefined }, regions[id][lang]))),
        h("p", { class: "cinema-note" }, english ? "Studio pages open in a new tab. Viewing availability varies by region." : "Страницы студий откроются в новой вкладке. Доступность просмотра зависит от региона."),
        h("ul", { class: "cinema-list" }, selection.map(f => {
            const studio = studios[f.country];
            return h("li", { key: f.page },
                h(Print, { scene: f.scene }),
                h("div", null,
                    h("p", { class: "cinema-meta" },
                        regions[f.country][lang],
                        " \u00B7 ",
                        f.year),
                    h("h3", null, f.title[lang]),
                    h("p", { class: "cinema-by" }, f.director[lang])),
                h("p", { class: "cinema-story" }, f.synopsis[lang]),
                h("a", { href: studio.url + f.page, target: "_blank", rel: "noopener noreferrer nofollow", referrerpolicy: "no-referrer", hreflang: studio.lang, "aria-label": (english ? "Film page" : "Страница фильма") + " «" + f.title[lang] + "» · " + studio.name[lang] },
                    studio.name[lang],
                    h("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", "stroke-width": "1.65", "aria-hidden": "true" },
                        h("path", { d: "M3 13 13 3M4 3h9v9" }))));
        })));
}
