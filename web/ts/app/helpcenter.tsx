import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { DemoNotice } from "./legal.js";
import { Icon } from "./shellparts.js";
import { usePath } from "./router.js";

export const questions = [
  {id:"SN-201",category:"Монеты",q:"Как проверить покупку монет или запросить возврат?",a:"В кошельке откройте «Покупки за рубли» и проверьте статус заказа. Для обращения подготовьте номер, дату и сумму заказа. Не передавайте данные карты и коды подтверждения.",href:"/coins",label:"Монеты, платежи и возвраты"},
  {id:"SN-101",category:"Аккаунт",q:"Как найти все мои комментарии?",a:"Выгрузите сохранённые комментарии своего аккаунта в CSV. В файле будут текст, дата и ID записи. Удалённые комментарии не восстанавливаются.",href:"/help/comments",label:"Скачать мои комментарии"},
  {id:"SN-102",category:"Аккаунт",q:"Как настроить приватность профиля?",a:"Откройте настройки приватности. Выберите, кто видит профиль, список друзей и ваш статус онлайн, кто может писать вам и находить через поиск. Нажмите «Сохранить».",href:"/settings?tab=privacy",label:"Приватность"},
  {id:"SN-103",category:"Аккаунт",q:"Как защитить вход в аккаунт?",a:"Откройте настройки безопасности. Для профиля с входом через Mango ID выберите «Настроить защиту в Mango ID»: пароль и второй фактор проверяются там. Для локального аккаунта SocialNet подключите приложение-аутентификатор, подтвердите одноразовый код и сохраните резервные коды. Активные сеансы SocialNet доступны в этом же разделе.",href:"/settings?tab=security",label:"Безопасность"},
  {id:"SN-104",category:"Аккаунт",q:"Как восстановить пароль?",a:"На странице входа выберите восстановление пароля и укажите почту аккаунта. Для получения письма на сервере должна быть настроена почтовая доставка.",href:"/forgot-password",label:"Восстановить пароль"},
  {id:"SN-105",category:"Фото и истории",q:"Как загрузить несколько фотографий?",a:"В разделе «Фото» нажмите «Загрузить фото» и выберите несколько файлов JPEG, PNG или GIF. Размер каждого файла — до 10 МБ. После загрузки снимки появятся в галерее.",href:"/photos",label:"Мои фотографии"},
  {id:"SN-106",category:"Фото и истории",q:"Как выбрать альбомы для вкладки «Фото»?",a:"Нажмите шестерёнку в разделе «Фото», отметьте нужные альбомы и сохраните выбор. Настройка действует в этом браузере и не изменяет доступ к опубликованным снимкам.",href:"/photos",label:"Настроить фотографии"},
  {id:"SN-107",category:"Фото и истории",q:"Что происходит с фотографией в архиве?",a:"Архив скрывает снимок из основной фотогалереи. Фото остаётся в опубликованных записях и сообщениях. В меню «…» откройте архив, выберите снимок и нажмите «Восстановить».",href:"/photos",label:"Открыть галерею"},
  {id:"SN-108",category:"Фото и истории",q:"Сколько времени доступна история?",a:"История доступна 24 часа. Чтобы добавить её, нажмите «Моя история» в ленте, выберите фото, добавьте подпись и опубликуйте. При просмотре можно поставить историю на паузу или перейти к следующей.",href:"/",label:"Перейти в ленту"},
  {id:"SN-109",category:"Музыка и видео",q:"Какие аудиофайлы можно загрузить?",a:"Поддерживаются MP3, OGG, FLAC, WAV и M4A размером до 50 МБ и длительностью от 1 секунды до 20 минут. В разделе «Музыка» нажмите кнопку загрузки, выберите файл и заполните название и исполнителя.",href:"/music",label:"Открыть музыку"},
  {id:"SN-110",category:"Музыка и видео",q:"Почему видео не появляется сразу после загрузки?",a:"После загрузки видео обрабатывается сервером. В видеотеке отображается его состояние. Поддерживаются MP4, MOV, MKV и WEBM до 1 ГБ и 30 минут. При ошибке обработки попробуйте загрузить другой файл.",href:"/videos",label:"Мои видео"},
  {id:"SN-111",category:"Общение",q:"Как заблокировать пользователя?",a:"В настройках откройте «Чёрный список», нажмите «Добавить в чёрный список», найдите пользователя по имени и нажмите «Заблокировать». В этом же разделе можно снять блокировку.",href:"/settings?tab=blocks",label:"Чёрный список"},
  {id:"SN-112",category:"Общение",q:"Как изменить уведомления?",a:"В настройках уведомлений выберите нужные типы событий, Push и почтовую сводку. Сохраните изменения. Колокольчик сверху открывает последние события, а раздел «Уведомления» — полный список.",href:"/settings?tab=notifications",label:"Настроить уведомления"},
  {id:"SN-113",category:"Сообщества",q:"Как создать сообщество?",a:"Откройте «Сообщества», нажмите «Создать сообщество», заполните название и адрес. Выберите открытый доступ или закрытое сообщество со вступлением по заявке.",href:"/communities",label:"Мои сообщества"},
  {id:"SN-114",category:"Сообщества",q:"Где искать сообщества, которыми я управляю?",a:"В разделе «Сообщества» откройте вкладку «Управляемые». Она показывает сообщества, где вы владелец, администратор или редактор.",href:"/communities",label:"Открыть сообщества"},
  {id:"SN-115",category:"Походы",q:"Как найти поход и маршрут?",a:"В разделе «Походы» выберите мероприятие и ознакомьтесь с описанием, маршрутом и условиями участия. Для записи своего маршрута откройте «Записать трек» и разрешите доступ к геолокации.",href:"/hikes",label:"Найти поход"},
  {id:"SN-116",category:"Настройки",q:"Как изменить тему и боковое меню?",a:"В разделе «Аккаунт и внешний вид» выберите тему или откройте настройку пунктов меню. Тема и состав меню сохраняются в этом браузере. Основные разделы остаются доступными.",href:"/settings",label:"Внешний вид"},
  {id:"SN-117",category:"Монеты",q:"Где посмотреть баланс и подписку?",a:"Баланс и операции доступны в кошельке socialnet. Условия, срок действия и возможности подписки «Плюс» находятся в отдельном разделе подписки.",href:"/settings?tab=wallet",label:"Открыть кошелёк"},
];
const helpTopics:Record<string,{icon:string;description:string}>={
  "Аккаунт":{icon:"profile",description:"Вход, профиль и защита"},
  "Фото и истории":{icon:"photo",description:"Альбомы и публикации"},
  "Музыка и видео":{icon:"music",description:"Загрузка файлов"},
  "Общение":{icon:"message",description:"Сообщения и уведомления"},
  "Сообщества":{icon:"people",description:"Создание и управление"},
  "Походы":{icon:"route",description:"Маршруты и встречи"},
  "Настройки":{icon:"settings",description:"Внешний вид и меню"},
  "Монеты":{icon:"wallet",description:"Покупки и возвраты"},
};
function HelpArt(){
  return <svg class="help-art" aria-hidden="true" viewBox="0 0 260 190" fill="none">
    <defs>
      <linearGradient id="help-foam" x2=".6" y2=".95"><stop stop-color="#fff"/><stop offset="1" stop-color="#bfdeff"/></linearGradient>
      <linearGradient id="help-panel" x2=".2" y2="1"><stop stop-color="#83ffed"/><stop offset="1" stop-color="#0dc4d8"/></linearGradient>
    </defs>
    <circle cx="123" cy="94" r="90" fill="white" opacity=".08"/>
    <ellipse cx="125" cy="98" rx="128" ry="50" transform="rotate(-22 125 98)" stroke="#a9daff" opacity=".6"/>
    <g fill="#fff"><path d="M34 33l3 11 11 3-11 3-3 11-3-11-11-3 11-3zm178-13 4 13 13 4-13 4-4 13-4-13-13-4 13-4z"/><circle cx="48" cy="159" r="4"/></g>
    <g transform="rotate(-10 122 90)">
      <path d="M59 62q0-26 26-26h71q26 0 26 26v43q0 26-26 26h-46l-27 19v-19q-24-2-24-26Z" fill="#2663c9" transform="translate(3 7)"/>
      <path d="M59 62q0-26 26-26h71q26 0 26 26v43q0 26-26 26h-46l-27 19v-19q-24-2-24-26Z" fill="url(#help-foam)" stroke="white" stroke-width="2"/>
      <path d="M104 72c1-19 33-20 33-2 0 12-17 11-17 23" stroke="#3263eb" stroke-linecap="round" stroke-width="10"/><circle cx="120" cy="110" r="6" fill="#3263eb"/>
    </g>
    <g transform="rotate(10 189 132)">
      <path d="M153 115q0-17 17-17h42q17 0 17 17v23q0 17-17 17h-3v12l-19-12h-20q-17 0-17-17z" fill="url(#help-panel)" stroke="#cefff8" stroke-width="2"/>
      <path d="M174 127h.01m17 0h.01m17 0h.01" stroke="#164c93" stroke-width="9" stroke-linecap="round"/>
    </g>
  </svg>;
}

const quickHelp=[
  ["Восстановить доступ","Как восстановить пароль?"],
  ["Уведомления","Как изменить уведомления?"],
  ["Загрузка видео","Почему видео не появляется сразу после загрузки?"]
];
const normalizeHelp=(s:string)=>s.toLocaleLowerCase("ru").replace(/ё/g,"е").trim();

export function HelpPage(){
  const [q,setQ]=useState("");
  const [category,setCategory]=useState("Все");
  const [mode,setMode]=useState("topics");
  const input=useRef<HTMLInputElement>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  const categories=Object.keys(helpTopics);
  const search=normalizeHelp(q);
  const words=search.split(/\s+/);
  const found=questions.filter(x=>{
    const text=normalizeHelp(`${x.q} ${x.a} ${x.category}`);
    return (category==="Все"||x.category===category)&&words.every(word=>text.includes(word));
  });
  const showAnswers=()=>requestAnimationFrame(()=>{
    heading.current?.focus({preventScroll:true});
    heading.current?.scrollIntoView({block:"start"});
  });
  const reset=()=>{setQ("");setCategory("Все");input.current?.focus();};
  const groups=mode==="list"?["Все вопросы"]:categories.filter(c=>found.some(x=>x.category===c));
  const article=questions.find(x=>x.id===new URLSearchParams(location.search).get("article"));
  if(article) return <section class="library-panel help-center"><a href="/help">← Справка</a><p>{article.id} · {article.category}</p>
    <h1>{article.q}</h1><p>{article.a}</p><p><a href={article.href}>{article.label} →</a></p>
    <p><a href={`/support?article=${article.id}`}>Задать вопрос по статье</a></p>
    <a href={`/forms?article=${article.id}`}>Заявка с файлами через CloudBox</a></section>;
  return <section class="help-center help-redesign sn-guide">
    <header class="help-hero sg-banner">
      <div class="help-intro">
        <h1>Чем вам помочь?</h1>
        <form role="search" class="help-search-box" onSubmit={e=>{e.preventDefault();showAnswers();}}>
          <Icon name="search"/>
          <input ref={input} type="search" aria-label="Поиск по справке" placeholder="Поиск по справке" value={q}
            onInput={e=>{setQ(e.currentTarget.value);setCategory("Все");}}/>
          {q&&<button type="button" class="help-search-clear" aria-label="Очистить поиск" onClick={reset}><Icon name="close"/></button>}
        </form>
        <div class="help-shortcuts" role="group" aria-label="Быстрые ответы">
          {quickHelp.map(([label,query])=><button key={label} onClick={()=>{setCategory("Все");setQ(query);showAnswers();}}>{label}</button>)}
        </div>
      </div>
      <HelpArt/>
    </header>
    {!search&&<section class="help-topic-section" aria-label="Темы справки">
      <div class="help-section-title"><h2>Выберите тему</h2><a href="/support"><Icon name="message"/>Мои обращения</a></div>
      <div class="help-topic-grid">{categories.map(c=>
        <button key={c} class="help-topic-card" aria-pressed={category===c} onClick={()=>{setCategory(category===c?"Все":c);showAnswers();}}>
          <span class="sg-symbol"><Icon name={helpTopics[c].icon}/></span>
          <span class="help-topic-copy"><strong>{c}</strong><small>{helpTopics[c].description}</small></span>
          <NextIcon/>
        </button>
      )}</div>
    </section>}
    <div class="help-content-grid">
      <div class="help-answer-panel sg-panel">
        <div class="help-answer-heading">
          <h2 ref={heading} tabIndex={-1}>{search?"Результаты поиска":category==="Все"?"Вопросы и ответы":category}</h2>
          {found.length>0&&category==="Все"&&<div class="help-view-toggle" role="group" aria-label="Вид справки">
            <button aria-pressed={mode==="topics"} onClick={()=>setMode("topics")}>По темам</button>
            <button aria-pressed={mode==="list"} onClick={()=>setMode("list")}>Списком</button>
          </div>}
        </div>
        <div class="help-result-count" role="status" aria-live="polite">
          Найдено вопросов — {found.length}
          {(category!=="Все"||q)&&<button onClick={reset}>Сбросить фильтры</button>}
        </div>
        {found.length===0?<div class="help-no-results">
          <Icon name="search"/><h3>Пока ничего не нашлось</h3>
          <p>Сократите запрос или попробуйте другие слова.</p>
          <button class="help-primary-link" onClick={reset}>Показать все вопросы</button>
        </div>:groups.map(c=><section class="help-answer-group" key={c}>
          {mode==="topics"&&category==="Все"&&<h3>{c}</h3>}
          {found.filter(x=>mode==="list"||x.category===c).map(x=><details class="help-question" key={x.q}>
            <summary><span>{x.q}</span><NextIcon/></summary>
            <div class="help-answer-body"><p>{x.a}</p><p><a href={`/help?article=${x.id}`}>Статья {x.id} · помощь</a></p><a href={x.href}>{x.label}<NextIcon/></a></div>
          </details>)}
        </section>)}
      </div>
      <aside class="help-side">
        <section class="help-contact-card sg-panel">
          <span class="sg-symbol"><Icon name="message"/></span>
          <h2>Нужна помощь?</h2>
          <p>Опишите, что произошло. Ответ появится в разделе «Мои обращения».</p>
          <a class="help-primary-link" href="/support">Обратиться в поддержку</a><p><a href="/reports/mine">Мои жалобы и обжалования</a></p>
        </section>
        <nav class="help-useful-links sg-panel" aria-label="Полезные ссылки">
          <a href="/coins">Монеты и возвраты<NextIcon/></a>
          <a href="/safety">Центр безопасности<NextIcon/></a>
          <a href="/legal-info">Правила и документы<NextIcon/></a>
          <a href="/about">О SocialNet<NextIcon/></a>
        </nav>
      </aside>
    </div>
  </section>;
}

function GuideHero({title,description,safety=false,topic}:{title:string;description:string;safety?:boolean;topic?:string}) {
  return <div class={"sg-banner"+(safety?" sg-protect":"")}>
    <div><h1>{title}</h1><p>{description}</p></div>
    <svg class="sg-art" viewBox="0 0 270 188" aria-hidden="true" fill="none">
      <defs>
        <linearGradient id="sn-page" x1="0" x2="0.72" y1="0" y2="1"><stop stop-color="white"/><stop offset="1" stop-color="#c4daff"/></linearGradient>
        <linearGradient id="sn-badge" x1=".2" x2=".8" y1="0" y2="1"><stop stop-color="#8fffe4"/><stop offset="1" stop-color="#00b6c8"/></linearGradient>
      </defs>
      <circle cx="143" cy="99" r="83" fill="#fff" opacity=".1"/>
      <ellipse cx="137" cy="99" rx="128" ry="49" stroke="white" opacity=".45" transform="rotate(-21 137 99)"/>
      <g fill="#fff"><path d="M40 42l3 10 10 3-10 3-3 10-3-10-10-3 10-3zm172 78 3 9 9 3-9 3-3 9-3-9-9-3 9-3z"/><circle cx="202" cy="28" r="4"/><circle cx="75" cy="156" r="3"/></g>
      {topic ? <g>
        <g transform="rotate(-12 105 83)">
          <rect x="58" y="28" width="110" height="99" rx="22" fill="url(#sn-page)"/>
          <rect x="68" y="38" width="90" height="79" rx="14" fill="#729cff"/>
          <circle cx="126" cy="61" r="12" fill="#ffe085"/>
          <path d="M68 100 97 68l24 26 13-13 24 22v1q0 13-13 13H81q-13 0-13-13z" fill="#c4e6ff"/>
        </g>
        <g transform="rotate(10 162 118)">
          <path d="M120 80h76a18 18 0 0 1 18 18v30a18 18 0 0 1-18 18h-8l-18 17v-17h-50a18 18 0 0 1-18-18V98a18 18 0 0 1 18-18z" fill="url(#sn-badge)" stroke="#fff" stroke-width="3"/>
          {topic==="authors"?<path d="m149 96 28 17-28 17Z" fill="white"/>:<path d="M133 114h.01m24 0h.01m24 0h.01" stroke="#fff" stroke-width="11" stroke-linecap="round"/>}
        </g>
      </g> : safety ?
 <g transform="rotate(8 140 95)">
        <path d="M138 22 202 46v44q0 45-64 78-64-33-64-78V46z" fill="url(#sn-page)" stroke="#fff" stroke-width="3"/>
        <path d="M138 35 190 55v35q0 37-52 64-52-27-52-64V55z" fill="#4275f9"/>
        <path d="M119 86V74a19 19 0 1 1 38 0v12" stroke="white" stroke-width="8"/>
        <rect x="107" y="82" width="62" height="45" rx="12" fill="url(#sn-badge)"/>
        <path d="M138 100v9" stroke="#174089" stroke-width="7" stroke-linecap="round"/>
      </g> : <g>
        <rect x="77" y="35" width="96" height="122" rx="13" fill="#95baff" transform="rotate(-13 125 96)"/>
        <g transform="rotate(9 143 86)">
          <rect x="96" y="22" width="97" height="128" rx="13" fill="url(#sn-page)" stroke="white" stroke-width="2"/>
          <path d="M116 49h28" stroke="#3c66ec" stroke-width="9" stroke-linecap="round"/>
          <path d="M116 73h56m-56 15h56m-56 15h32m-32 15h21" stroke="#9fb8f4" stroke-width="6" stroke-linecap="round"/>
        </g>
        <circle cx="184" cy="134" r="30" fill="url(#sn-badge)" stroke="white" stroke-width="3"/>
        <path d="m171 134 9 9 17-18" stroke="white" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/>
      </g>}
    </svg>
  </div>;
}
function NextIcon(){
  return <svg class="sg-next" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 5 7 7-7 7"/></svg>;
}
const docIcons:Record<string,string>={terms:"file",privacy:"shield",consent:"edit",community:"people",moderation:"message"};
function displayDate(version:string) {
  const date=version.match(/^(\d{4})-(\d\d)-(\d\d)$/);
  return date ? [date[3],date[2],date[1]].join(".") : version;
}
export function LegalIndex(){
  const docs=useLoad(()=>get<{test_operator:boolean;documents:{key:string;title:string;url:string;version:string}[]}>("/legal"),[]);
  return <section class="sn-guide sg-documents">
    <GuideHero title="Правовая информация" description="Правила SocialNet, условия использования сервиса и документы о защите ваших данных."/>
    {docs.data?.test_operator&&<DemoNotice/>}
    <div class="sg-panel">
      <h2>Документы</h2>
      {docs.error?<div><ErrorLine error={docs.error}/><button class="ghost" onClick={docs.reload}>Повторить загрузку</button></div>
        :!docs.data?<Loading/>:docs.data.documents.length===0?<p>Документов пока нет.</p>
        :<ul class="sg-list">{docs.data.documents.map(d=><li key={d.key}>
          <a href={d.url} data-external>
            <span class="sg-symbol"><Icon name={docIcons[d.key] || "file"}/></span>
            <span class="sg-name">{d.title}</span>
            <span class="sg-edition">Редакция {displayDate(d.version)}</span>
            <NextIcon/>
          </a>
        </li>)}</ul>}
    </div>
    <div class="sg-shortcuts">
      <a href="/coins"><Icon name="wallet"/>Монеты, платежи и возвраты<NextIcon/></a>
      <a href="/safety"><Icon name="shield"/>Центр цифрового комфорта<NextIcon/></a>
    </div>
  </section>;
}
function SafetyGuide(){
  const {title,intro,cards}=pages.safety;
  return <section class="sn-guide sg-safety">
    <GuideHero title={title} description={intro} safety/>
    <div class="sg-grid">{cards.map(([heading,description,url,label],i)=>
      <a class="sg-safety-link" key={url} href={url}>
        <span class="sg-symbol"><Icon name={["shield","people","profile","bell"][i]}/></span>
        <h2>{heading}</h2><p>{description}</p>
        <span class="sg-action">{label}<NextIcon/></span>
      </a>
    )}</div>
    <div class="sg-panel sg-faq">
      <h2>Частые вопросы</h2>
      <details><summary>Что делать, если я заметил чужой вход?</summary>
        <p>Проверьте активные сеансы и завершите незнакомые. Смените пароль и включите подтверждение входа. Если вы входите через Mango ID, проверьте защиту и в самом Mango ID.</p>
        <a href="/settings?tab=security">Проверить безопасность</a>
      </details>
      <details><summary>Как ограничить нежелательные сообщения?</summary>
        <p>Выберите, кто может писать вам, в разделе «Приватность». Для отдельного пользователя откройте «Чёрный список».</p>
        <a href="/settings?tab=privacy">Настроить приватность</a>
      </details>
      <details><summary>Как обжаловать решение модерации?</summary>
        <p>Посмотрите порядок обращения и сведения, которые нужно приложить к жалобе.</p>
        <a href="/legal/moderation" data-external>Модерация и обжалование</a>
      </details>
    </div>
    <div class="sg-shortcuts">
      <a href="/help"><Icon name="help"/>Справочный центр<NextIcon/></a>
      <a href="/legal-info"><Icon name="file"/>Правовая информация<NextIcon/></a>
    </div>
  </section>;
}
const pages:Record<string,{title:string;intro:string;cards:[string,string,string,string][]}>={
 about:{title:"Общение начинается с интереса",intro:"SocialNet объединяет ленту, сообщества, музыку, фотографии и инструменты для совместных походов.",cards:[["Делитесь моментами","Публикуйте записи, фотографии и истории.","/","Открыть ленту"],["Находите своих","Создавайте сообщества вокруг общих интересов.","/communities","Сообщества"],["Отправляйтесь вместе","Находите походы, маршруты и попутчиков.","/hikes","Походы"]]},
 authors:{title:"Всё для авторов SocialNet",intro:"Истории, фотографии, видео и сообщества — выберите свой способ рассказать о важном.",cards:[["Соберите сообщество","Создайте место для читателей и участников.","/communities","Создать сообщество"],["Пишите статьи","Подготовьте подробный материал и поделитесь опытом.","/articles/new","Написать статью"],["Планируйте публикации","Просматривайте и управляйте отложенными записями.","/scheduled","Отложенные записи"],["Публикуйте видео","Загружайте ролики и следите за их обработкой.","/videos","Мои видео"]]},
 business:{title:"Ваше сообщество в SocialNet",intro:"Рассказывайте о проекте, публикуйте новости и собирайте участников на мероприятия.",cards:[["Страница проекта","Открытое или закрытое сообщество с ролями участников.","/communities","Открыть сообщества"],["Встречи и походы","Организуйте мероприятие с описанием и маршрутом.","/hikes/new","Создать поход"],["Полезные материалы","Публикуйте статьи для участников сообщества.","/articles","Читать статьи"]]},
 safety:{title:"Центр цифрового комфорта",intro:"Управляйте общением, видимостью профиля и безопасностью аккаунта.",cards:[["Защитите вход","Подключите одноразовые коды и проверьте активные сеансы.","/settings?tab=security","Безопасность"],["Выберите аудиторию","Настройте доступ к профилю и личным сообщениям.","/settings?tab=privacy","Приватность"],["Управляйте общением","Добавляйте пользователей в чёрный список и снимайте блокировку.","/settings?tab=blocks","Чёрный список"],["Настройте события","Выберите уведомления, которые хотите получать.","/settings?tab=notifications","Уведомления"]]},
};
const infoSymbols:Record<string,string[]> = {
  about:["photo","people","hike"], authors:["people","edit","clock","video"],business:["people","calendar","file"]
};
export function InfoPage({kind}:{kind:string}){
  if(kind==="safety")return <SafetyGuide/>;
  const page=pages[kind]??pages.about;
  return <section class={"sn-guide sg-"+kind}>
    <GuideHero title={page.title} description={page.intro} topic={kind}/>
    <div class={"sg-grid"+(page.cards.length===3?" sg-three":"")}>
      {page.cards.map(([title,description,url,label],i)=>
        <a class="sg-safety-link" key={url} href={url}>
          <span class="sg-symbol"><Icon name={infoSymbols[kind]?.[i]||"file"}/></span>
          <h2>{title}</h2><p>{description}</p><span class="sg-action">{label}<NextIcon/></span>
        </a>)}
    </div>
    <div class="sg-shortcuts">
      <a href="/help"><Icon name="help"/>Справочный центр<NextIcon/></a>
      <a href="/safety"><Icon name="shield"/>Центр цифрового комфорта<NextIcon/></a>
    </div>
  </section>;
}
export function SidebarFooter(){const ref=useRef<HTMLDetailsElement>(null);const path=usePath();useEffect(()=>{if(ref.current)ref.current.open=false;},[path]);useEffect(()=>{const outside=(e:PointerEvent)=>{if(ref.current&&!ref.current.contains(e.target as Node))ref.current.open=false;};const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"&&ref.current?.open){ref.current.open=false;ref.current.querySelector("summary")?.focus();}};document.addEventListener("pointerdown",outside);document.addEventListener("keydown",esc);return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",esc);};},[]);return <footer class="sidebar-footer"><div><a href="/authors">Авторам</a><a href="/business">Для сообществ</a><a href="/developers">Разработчикам</a></div><details ref={ref}><summary>Ещё ⌄</summary><div class="sidebar-footer-menu"><a href="/about">О socialnet</a><a href="/legal-info">Правовая информация</a><a href="/data_protection?section=rules">Защита данных</a><a href="/safety">Цифровой комфорт</a><a href="/help">Помощь</a><span>Язык: русский</span></div></details></footer>;}
