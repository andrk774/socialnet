# Сопоставление API SocialNet с эталонной схемой

Проверено 2026-12-07. Основа SocialNet: `aca9cf6`. Дополнительно учтён геопоиск из этого изменения. Состояние развёртывания проверяется отдельно от аудита исходников.

Каталог: **569 методов, 44 группы** из [эталонной схемы API 5.199](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json), пакет `5.199.99`, commit `333481bd082ad747d4873ef4a77f9247097eeef0`.

Это аудит исходников и функциональных аналогов, а не проверка всех методов в работающем сервисе. Портал разработчиков не удалось прочитать напрямую; опубликованная схема может отставать от портала. REST API SocialNet не совместим с API внешней платформы. Отсутствие одноимённого метода или маршрута в таблице не доказывает отсутствия пользовательского сценария. Один маршрут может заменять несколько методов источника. Дополнительно учтён геопоиск из этого изменения. Состояние развёртывания проверяется отдельно от аудита исходников.

Дополнение 8 декабря: в Bug Tracker добавлены исполнитель, приоритет, закрытые
комментарии и уведомления; появился редактор локализации с проверкой и публикацией.
См. [текущий отчёт и ограничения](reports/support-localization-2026-12-08.md).
Права сторонних API-токенов перечислены в [отдельном руководстве](THIRD_PARTY_API.md).

## Как читать результат

- Проверены группы методов, параметры снимка источника, обработчики, модели и маршруты SocialNet. Приведённые файлы — основания выводов; они не являются доказательством успешного промышленного испытания.
- «Есть близкая функция» означает похожий сценарий, а не равенство полей, лимитов, ошибок или прав. «Частично» указывает на конкретное отличие. «Аналог операции не найден» относится к проверенным исходникам и описанной операции, а не автоматически ко всему разделу.
- Пустой маршрут означает, что точный REST-маршрут в этой строке не сопоставлен. Вывод о функции находится в колонке note и в обзоре группы.
- Административные полномочия источника, инструменты сотрудников из видео 2017 года и внутренние API не раскрываются публичной схемой. Их нельзя восстановить по этому каталогу.
- В этом снимке нет группы audio. Музыка SocialNet не считается отсутствующей и не оценивается по отсутствующей группе источника.

## Что сделать в первую очередь

| Приоритет | Направление | Конкретное дополнение |
| --- | --- | --- |
| P1 | Сообщения | Реакции, важные сообщения, отзываемые ссылки-приглашения, аватар беседы, отдельная выдача вложений и восстановление удалённого. |
| P1 | Записи | Репост с исходным автором, закрепление, восстановление, редактирование комментария и открытие/закрытие комментариев. |
| P1 | Фото | Отметки людей и подтверждение отметок, полноценное управление альбомами, управление комментариями и отдельная жалоба на фото. |
| P1 | Видео | Видеоальбомы, отдельные комментарии к видео, выбранная автором миниатюра и oEmbed. |
| P1 | Друзья и сообщества | Произвольные списки друзей, темы обсуждений, адреса/ссылки сообщества, несколько Callback-серверов. |
| P1 | Bug Tracker | Исполнитель, приоритет, внутренние заметки и уведомления добавлены 8 декабря. Отдельные поля продукта/сборки и вложения остаются расширением. |
| P2 | Реклама и монетизация | Действующий биллинг вместо тестового, ретаргетинг, пиксели, аудитории, лид-формы и подписки на авторов. |
| P2 | Маркет | Варианты/SKU, свойства, альбомы, фото товара, отзывы и жалобы на товары. |
| P2 | Платформа приложений | Изолированное KV-хранилище, виджеты сообщества, группы тестирования и согласия на уведомления приложения. |
| P2 | API для разработчиков | Выбрать необходимые уже реализованные операции и безопасно открыть их через scopes, с тестами запрета и разграничения доступа. |

P1 — основные пользовательские сценарии и инструменты сопровождения; P2 — расширения платформы; P3 — специальные возможности по потребности. Это предлагаемая очерёдность, не список автоматически разрешённых изменений.

## Покрытие API для сторонних приложений

В локальном OpenAPI описано **668 HTTP-операций**, включая внутренние и административные. В `scopeRoutes` перечислено **174 разрешённых шаблонов операций** для API-токенов. Эти числа не сопоставимы напрямую с числом методов источника и не дают процент готовности.

Например, получение фотоальбомов, изменение/удаление сообщения и управление рекламой присутствуют в приложении, но соответствующие маршруты не включены в allowlist сторонних API-токенов. Это может быть намеренным ограничением, а не дефектом. Разрешение scope не отменяет проверки владельца, аудитории, роли и дополнительных ограничений бота. Основание: [scopes.go](../internal/httpapi/scopes.go) и [OpenAPI](../api/openapi.json).

## Все группы

| Группа | Методов | Уже реализовано в SocialNet | Что отсутствует или неполно |
| --- | ---: | --- | --- |
| [account](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L10) | 18 | Профиль, пароль, блокировки, присутствие, устройства FCM/WebPush, настройки уведомлений, OAuth-разрешения и отзыв доступа. | Не весь набор счётчиков и настроек источника сопоставлен. Нет выделенной модели рекламных offers; её необходимость для SocialNet не установлена. |
| [ads](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L517) | 47 | Кампании, креатив с текстом и ссылкой, бюджет/CPM, модерация, показ, события показа/клика, город и ограничение частоты. | Нет агентских кабинетов/клиентов, ретаргетинговых аудиторий и пикселей, look-alike, загрузки контактов, демографии и прогноза охвата. Сервер явно возвращает mode=test и billing_enabled=false; действующий рекламный биллинг не реализован в этом обработчике. |
| [apps](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L1930) | 20 | Каталог приложений, страницы без кода, hosted-пакеты, OAuth/scopes, редакторы и preview; рейтинги игр и достижения. | Нет управляемых групп тестировщиков с метаданными сборки, app-snippets, приглашений app-request и промоподарков как самостоятельных API. Preview не заменяет группы тестирования. Также нет отдельных политик мини-приложения и согласия на его уведомления. |
| [appWidgets](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L2557) | 8 | Приложения можно добавлять в сообщества. | Нет динамического виджета приложения на странице сообщества и отдельного хранилища/жизненного цикла изображений виджета. |
| [auth](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L2763) | 1 | Есть восстановление пароля и независимые от Mango ID способы входа. | Нужен отдельный разбор семантики auth.restore; отличие протокола входа не считается отсутствием восстановления. |
| [board](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L2786) | 13 | Есть раздел обсуждений сообщества как редактируемые материалы wiki. | Нет полноценной модели тем форума: отдельные комментарии темы, закрепление, закрытие/открытие, восстановление комментариев. |
| [bugtracker](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L3303) | 14 | Обращения поддержки с ответами и статусом open/closed; отчёты об уязвимостях; проекты тестирования и заявки с рассмотрением. | Нет полноценного Bug Tracker: приоритетов, исполнителей, продуктов/версий/сборок и групп сотрудников. Флаг staff обозначает автора ответа, а не скрытый внутренний комментарий; отдельной видимости внутренних заметок нет. Уведомления по жизненному циклу заявки требуют реализации/проверки. |
| [calls](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L3731) | 2 | Создание и завершение звонков, история, комнаты, конфигурация и серверный медиарежим. | Нет подтверждения полного соответствия calls.start/forceFinish. Проверка звонков между разными сетями — отдельная задача, наличие маршрута её не заменяет. |
| [database](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L3760) | 12 | В профиле есть город; есть карты и геопоиск. | Нет централизованных связанных справочников стран, регионов, городов, метро, школ, университетов, факультетов и кафедр. Текстовое поле города не заменяет справочник. |
| [docs](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L4118) | 12 | Загрузка, список своих документов, переименование, удаление и скачивание. | Нет публичного поиска по каталогу документов, добавления чужого документа в свою библиотеку, восстановления удалённых и API типов документов. Специальные upload-server методы источника заменены прямой загрузкой. |
| [donut](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L4461) | 4 | Есть пожертвования, кошелёк и Plus. | Нет отдельных платных подписок на автора/сообщество с периодическим продлением и проверкой прав подписчика; Plus и разовый донат не равны Donut. |
| [downloadedGames](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L4555) | 1 | Есть браузерные игры. | Нет учёта купленной лицензии загружаемой игры и API проверки оплаченного доступа. |
| [execute](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L4570) | 1 | Есть отдельные REST-вызовы. | Нет исполнения пакетного серверного сценария, аналогичного execute. Такой механизм необязателен: безопасный ограниченный batch API можно проектировать отдельно. |
| [fave](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L4577) | 23 | Закладки для записей, видео и треков; коллекции с записями, фотографиями, видео и внешними ссылками. | Нет единого каталога закладок всех типов источника, меток с переупорядочиванием/множественным назначением, отметки просмотра и специальных операций для страниц/товаров/статей. Коллекции частично решают задачу группировки. |
| [friends](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L5106) | 17 | Друзья, входящие/исходящие заявки, отклонение, возможные друзья, фиксированные категории и настройки видимости списка. | Нет произвольных списков друзей с созданием/переименованием/удалением. Отдельных API взаимных, недавно добавленных, друзей приложения и пакетной проверки отношений не найдено; онлайн/поиск можно частично получать из списка. |
| [gifts](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L5699) | 1 | Каталог подарков, отправка и список подарков пользователя. | Основной пользовательский сценарий есть. Полное равенство полей и правил видимости gifts.get не устанавливалось. |
| [groups](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L5728) | 51 | Сообщества, участники, роли, приглашения, заявки, баны, разделы, события, бот-токены, Callback и Long Poll. | Нет справочника адресов филиалов, управляемых ссылок с порядком, CRM-меток/заметок об участниках и нескольких Callback-серверов на сообщество. Полный набор online/market-переключателей источника не сопоставлен. |
| [leadForms](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L8292) | 7 | Есть фиксированный workflow формы с текстом, файлами, согласием и доставкой в CloudBox/Messenger. | Нет конструктора рекламных лид-форм с произвольными полями, самостоятельным CRUD форм, каталогом лидов по форме и привязкой к рекламной кампании. |
| [likes](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L8569) | 4 | Лайки/реакции записей и комментариев, списки реагировавших. | Не реализована единая реакционная модель для всех типов объектов источника; отдельно проверить фото, видео, товары. |
| [market](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L8771) | 45 | Товары, категории, цены/остатки, корзина, покупатель/продавец, заказы, статусы, трекинг и расчёт внутренними монетами. | Нет альбомов товаров, характеристик/вариантов и группировки SKU, отдельной загрузки фотографий товара, отзывов/комментариев товара, восстановления и переупорядочивания. Наличие внутренних расчётов не подтверждает реальный эквайринг. Общая система жалоб не принимает объект товара. |
| [messages](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L10682) | 48 | Диалоги, беседы, роли, текст и вложения, пересылка, поиск, редактирование/удаление, read/typing, закрепление, темы, расписание и WebSocket. | Нет отдельных реакций на сообщения, важных сообщений/бесед, статуса «обработано», приглашения по ссылке с отзывом, аватара беседы и восстановления удалённого. Нет самостоятельной выдачи всех вложений диалога. WebSocket вместо Long Poll сам по себе не недостаток. Нет отдельного выдаваемого/отзываемого согласия на сообщения сообщества; действуют другие правила приватности и ответа бота. |
| [newsfeed](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L12716) | 15 | Лента друзей/сообществ/интересов, рекомендации источников, фильтры авторов/слов/тем, пользовательские ленты «антенны» и поиск. | Нет отдельных лент упоминаний и комментариев, индивидуального ignore/unignore записи и полного управления подпиской на обсуждение. Наличие рекомендации по интересам не доказывает ML-ранжирование. |
| [notes](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L13298) | 10 | Есть статьи с созданием, редактированием, просмотром и удалением. | Нет самостоятельной модели заметки источника с отдельными комментариями, их редактированием и восстановлением; статьи являются лишь близким форматом. |
| [notifications](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L13641) | 3 | Центр уведомлений, отметка прочтения, настройки, mute/remove, WebPush/FCM и административная отправка. | Нет общего разрешённого SDK-вызова для стороннего приложения, эквивалентного notifications.sendMessage; административная отправка требует других полномочий. |
| [orders](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L13752) | 7 | Есть внутренние покупки, кошелёк, Plus и товарные заказы. | Нет универсального API платёжных заказов/подписок стороннего приложения с service-token и состояниями как orders.*. Это другой домен, чем market.getOrders. |
| [pages](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L13939) | 8 | Материалы wiki сообществ, история версий, редактирование и права доступа. | Нет отдельного публичного парсера синтаксиса источника wiki и команды очистки его кэша. По версиям/названиям нужен разбор формата ответов; имеющаяся wiki не отсутствует. |
| [photos](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L14195) | 44 | Фото, альбомы (список/создание), перенос, архив, описание, комментарии, аватар/обложка. Геопоиск с радиусом и датами включён в это изменение и проверен локально. | Нет отметок людей с подтверждением, списка новых отметок, восстановления фото/комментария, редактирования/удаления комментария, переименования/удаления/обложки и порядка альбомов. Приватные фото из сообщений и стикеры не должны попадать в общую выдачу. Также нет отдельной жалобы на фото/комментарий фото; доступна жалоба на запись с фотографией. |
| [podcasts](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L15844) | 1 | Отдельные серии подкастов/аудиокниг, эпизоды, публикация, подписки, прогресс и поиск. | Для единственного метода podcasts.searchPodcast прямой пробел функции не найден; параметры и ответы не совместимы с внешней платформой. |
| [polls](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L15871) | 9 | Опросы в записях, несколько вариантов, анонимность, закрытие по времени, голосование/отзыв, список голосовавших с защитой анонимности. | Нет самостоятельного редактора уже созданного опроса, каталога фонов и загрузки фонового изображения опроса. |
| [prettyCards](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16222) | 6 | В рекламе есть обычный текстовый креатив со ссылкой. | Нет самостоятельных каруселей карточек с отдельным CRUD и загрузкой изображений PrettyCards. |
| [search](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16394) | 1 | Поиск людей, сообществ и контента; в это изменение включён геопоиск с радиусом и датами. | Отдельный контракт подсказок search.getHints не воспроизведён. Это не означает отсутствия поиска в SocialNet. |
| [secure](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16443) | 10 | OAuth/PKCE, API-токены и scopes, серверные проверки доступа. | Нет платформенного API баланса/транзакций приложения, app-событий, уровней, выдачи event-стикеров, SMS от приложения и внешнего счётчика. Проверку токена нужно отдельно сопоставить; безопасность сервера не равна группе secure.*. |
| [stats](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16725) | 3 | Статистика пользователя, кабинет автора, просмотры записей, статистика видео/аудио и CSV. | Нет полного отчёта охвата с демографией/источниками и всеми срезами источника. Просмотры и вовлечённость уже считаются. |
| [status](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16840) | 2 | Поле status_text профиля читается и изменяется через профиль. | Основная функция есть; status.get/status.set не нужны как дубликаты REST. Музыкальный статус и статус сообщества отдельно не сопоставлены. |
| [storage](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16885) | 3 | Сохранения некоторых встроенных игр /arcade/saves/{game}. | Нет универсального key-value хранилища с ключами и изоляцией пользователь × стороннее приложение. Фиксированные сохранения игр не заменяют storage.*. |
| [store](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L16977) | 5 | Пользовательские стикеры, генерация ИИ, эмодзи сообществ и подарки. | Нет отдельного избранного стикеров, словаря ключевых слов и каталога продуктов/пакетов стикеров через Store API. |
| [stories](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L17103) | 16 | Создание фото/видеоисторий, аудитория, лента, просмотры/зрители и удаление. | Нет отдельного скрытия историй автора, ответов на историю с управлением видимостью, поиска историй и самостоятельного API интеракций. |
| [streaming](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L17662) | 3 | Есть WebSocket пользовательских событий, Callback/Long Poll сообщества и видеоэфиры. | Нет общего сервиса выборки публичного потока событий по правилам/ключевым словам, его статистики и стемминга как Streaming API. Это не API видеотрансляций. |
| [translations](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L17720) | 1 | Есть универсальные ИИ-функции. | Нет выделенного пакетного API перевода texts + translation_language. translations.translate не является редактором локализации интерфейса; админка переводов — отдельная задача. |
| [users](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L17742) | 5 | Профили, короткие имена, поиск, приватность и жалобы. | Нет отдельных API списков подписчиков/подписок пользователя и пакетного users.get с набором ID в формате источника. Друзья и список сообществ частично покрывают смежные задачи. |
| [utils](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L18178) | 7 | Разрешение имён профилей/сообществ и экран внешней ссылки. | Нет сервиса коротких ссылок с историей/удалением и статистикой переходов, отдельного API серверного времени. Экран перехода не доказывает проверку антивирусом; защиту URL оценивать отдельно. |
| [video](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L18341) | 34 | Загрузка/обработка, миниатюры, поиск/видеолента, подписки, сохранённое, история, прогресс, субтитры, аудитория и эфиры с серверным медиарежимом. | Нет видеоальбомов с управлением порядком, отдельных веток комментариев видео и восстановления, oEmbed для сторонних сайтов и загрузки выбранной автором миниатюры. Комментарии к посту с видео не заменяют отдельный video comment. Нет отдельного справочника категорий эфиров. |
| [wall](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L19732) | 25 | Записи, вложения, аудитория, черновики, расписание, комментарии/ответы/реакции, удаление, поиск. | Нет отдельного репоста с исходным автором и списком репостов, закрепления записи профиля/сообщества, восстановления, редактирования комментария и переключателя open/closeComments. Нет рекламных stealth-публикаций и проверки ссылки на правообладателя. |
| [widgets](https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json#L20924) | 2 | Есть свой сайт и мини-приложения. | Нет внешних социальных виджетов для сайтов партнёров и API их страниц/комментариев. |

## Основания по исходникам

- **account**: [internal/httpapi/profile.go](../internal/httpapi/profile.go), [internal/httpapi/security_methods.go](../internal/httpapi/security_methods.go), [internal/httpapi/scopes.go](../internal/httpapi/scopes.go), [internal/httpapi/oauth.go](../internal/httpapi/oauth.go).
- **ads**: [internal/httpapi/advertising.go](../internal/httpapi/advertising.go).
- **apps**: [internal/httpapi/app_directory.go](../internal/httpapi/app_directory.go), [internal/httpapi/app_previews.go](../internal/httpapi/app_previews.go), [internal/httpapi/hosted_apps.go](../internal/httpapi/hosted_apps.go), [internal/httpapi/spoken_games.go](../internal/httpapi/spoken_games.go), [internal/httpapi/scopes.go](../internal/httpapi/scopes.go).
- **appWidgets**: [internal/httpapi/app_directory.go](../internal/httpapi/app_directory.go), [internal/httpapi/hosted_apps.go](../internal/httpapi/hosted_apps.go).
- **auth**: [internal/httpapi/auth_handlers.go](../internal/httpapi/auth_handlers.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **board**: [internal/httpapi/community_sections.go](../internal/httpapi/community_sections.go).
- **bugtracker**: [internal/httpapi/tickets.go](../internal/httpapi/tickets.go), [internal/httpapi/platform_programs.go](../internal/httpapi/platform_programs.go).
- **calls**: [internal/httpapi/calls.go](../internal/httpapi/calls.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **database**: [internal/httpapi/profile.go](../internal/httpapi/profile.go), [internal/httpapi/profile_sections.go](../internal/httpapi/profile_sections.go), [internal/httpapi/geo.go](../internal/httpapi/geo.go).
- **docs**: [internal/httpapi/documents.go](../internal/httpapi/documents.go), [internal/store/documents.go](../internal/store/documents.go).
- **donut**: [internal/httpapi/monetization.go](../internal/httpapi/monetization.go), [internal/store/plus.go](../internal/store/plus.go), [internal/store/monetization.go](../internal/store/monetization.go).
- **downloadedGames**: [internal/httpapi/spoken_games.go](../internal/httpapi/spoken_games.go), [internal/httpapi/arcade.go](../internal/httpapi/arcade.go).
- **execute**: [internal/httpapi/server.go](../internal/httpapi/server.go).
- **fave**: [internal/store/bookmarks.go](../internal/store/bookmarks.go), [internal/httpapi/collections.go](../internal/httpapi/collections.go).
- **friends**: [internal/httpapi/social.go](../internal/httpapi/social.go), [internal/httpapi/friend_categories.go](../internal/httpapi/friend_categories.go), [internal/httpapi/friend_suggestions.go](../internal/httpapi/friend_suggestions.go).
- **gifts**: [internal/httpapi/server.go](../internal/httpapi/server.go), [internal/store/wallet.go](../internal/store/wallet.go).
- **groups**: [internal/httpapi/community_management.go](../internal/httpapi/community_management.go), [internal/httpapi/community_sections.go](../internal/httpapi/community_sections.go), [internal/httpapi/community_appearance.go](../internal/httpapi/community_appearance.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **leadForms**: [internal/httpapi/form_workflow.go](../internal/httpapi/form_workflow.go).
- **likes**: [internal/httpapi/posts.go](../internal/httpapi/posts.go), [internal/httpapi/post_reactors.go](../internal/httpapi/post_reactors.go), [internal/store/post_reactors.go](../internal/store/post_reactors.go).
- **market**: [internal/httpapi/market.go](../internal/httpapi/market.go), [internal/httpapi/discovery.go](../internal/httpapi/discovery.go), [internal/store/market_payment.go](../internal/store/market_payment.go).
- **messages**: [internal/httpapi/messages.go](../internal/httpapi/messages.go), [internal/httpapi/message_edit.go](../internal/httpapi/message_edit.go), [internal/httpapi/message_search.go](../internal/httpapi/message_search.go), [internal/httpapi/chat_extras.go](../internal/httpapi/chat_extras.go), [internal/httpapi/ws.go](../internal/httpapi/ws.go).
- **newsfeed**: [internal/store/feed_preferences.go](../internal/store/feed_preferences.go), [internal/httpapi/feed_preferences.go](../internal/httpapi/feed_preferences.go), [internal/store/antennas.go](../internal/store/antennas.go), [internal/store/search.go](../internal/store/search.go).
- **notes**: [internal/store/articles.go](../internal/store/articles.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **notifications**: [internal/httpapi/notifications.go](../internal/httpapi/notifications.go), [internal/httpapi/admin_notifications.go](../internal/httpapi/admin_notifications.go), [internal/httpapi/admin_notification_batches.go](../internal/httpapi/admin_notification_batches.go), [internal/httpapi/scopes.go](../internal/httpapi/scopes.go).
- **orders**: [internal/store/payments.go](../internal/store/payments.go), [internal/store/plus.go](../internal/store/plus.go), [internal/httpapi/market.go](../internal/httpapi/market.go).
- **pages**: [internal/httpapi/community_sections.go](../internal/httpapi/community_sections.go).
- **photos**: [internal/httpapi/photo_library.go](../internal/httpapi/photo_library.go), [internal/httpapi/photo_comments.go](../internal/httpapi/photo_comments.go), [internal/store/photo_library.go](../internal/store/photo_library.go), [internal/httpapi/geo.go](../internal/httpapi/geo.go), [internal/httpapi/moderation.go](../internal/httpapi/moderation.go).
- **podcasts**: [internal/httpapi/spoken_games.go](../internal/httpapi/spoken_games.go).
- **polls**: [internal/store/polls.go](../internal/store/polls.go), [internal/httpapi/posts.go](../internal/httpapi/posts.go).
- **prettyCards**: [internal/httpapi/advertising.go](../internal/httpapi/advertising.go).
- **search**: [internal/store/search.go](../internal/store/search.go), [internal/httpapi/geo.go](../internal/httpapi/geo.go).
- **secure**: [internal/httpapi/scopes.go](../internal/httpapi/scopes.go), [internal/httpapi/oauth.go](../internal/httpapi/oauth.go), [internal/store/developer.go](../internal/store/developer.go).
- **stats**: [internal/httpapi/author_studio.go](../internal/httpapi/author_studio.go), [internal/httpapi/personal_stats.go](../internal/httpapi/personal_stats.go), [internal/httpapi/media_analytics.go](../internal/httpapi/media_analytics.go).
- **status**: [internal/httpapi/profile.go](../internal/httpapi/profile.go).
- **storage**: [internal/httpapi/arcade.go](../internal/httpapi/arcade.go), [internal/httpapi/scopes.go](../internal/httpapi/scopes.go).
- **store**: [internal/httpapi/server.go](../internal/httpapi/server.go), [internal/store/emoji.go](../internal/store/emoji.go).
- **stories**: [internal/httpapi/stories_events.go](../internal/httpapi/stories_events.go), [internal/httpapi/story_privacy.go](../internal/httpapi/story_privacy.go), [internal/store/stories.go](../internal/store/stories.go).
- **streaming**: [internal/httpapi/ws.go](../internal/httpapi/ws.go), [internal/httpapi/community_management.go](../internal/httpapi/community_management.go), [internal/httpapi/live.go](../internal/httpapi/live.go).
- **translations**: [internal/httpapi/ai.go](../internal/httpapi/ai.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **users**: [internal/httpapi/profile.go](../internal/httpapi/profile.go), [internal/store/social.go](../internal/store/social.go), [internal/httpapi/server.go](../internal/httpapi/server.go).
- **utils**: [internal/httpapi/server.go](../internal/httpapi/server.go), [web/ts/app/link-check.tsx](../web/ts/app/link-check.tsx), [web/ts/app/link-safety.ts](../web/ts/app/link-safety.ts).
- **video**: [internal/httpapi/videos.go](../internal/httpapi/videos.go), [internal/httpapi/video_experience.go](../internal/httpapi/video_experience.go), [internal/httpapi/discovery_polish.go](../internal/httpapi/discovery_polish.go), [internal/httpapi/live.go](../internal/httpapi/live.go).
- **wall**: [internal/httpapi/posts.go](../internal/httpapi/posts.go), [internal/httpapi/posts_extra.go](../internal/httpapi/posts_extra.go), [internal/store/posts.go](../internal/store/posts.go).
- **widgets**: [internal/httpapi/server.go](../internal/httpapi/server.go), [internal/httpapi/hosted_apps.go](../internal/httpapi/hosted_apps.go).

## Неопределённости

Построчная классификация завершена; точное совпадение параметров, лимитов и поведения не заявляется.

## Полный построчный список и воспроизведение

- [CSV: все методы, параметры, типы токенов, выводы, маршруты и основания](API_FEATURE_COMPARISON.csv).
- [Снимок официальной схемы](reference/reference-api-schema-5.199.json) и [лицензия MIT](reference/REFERENCE_SCHEMA_LICENSE.txt).
- [Результаты ручной сверки](reference/reference-api-review.json). Генератор проверяет полноту, существование файлов и явно сопоставленных маршрутов; он не выполняет анализ поведения автоматически.
- Старый [список названий](reference/reference-api-methods.txt) сохранён как исторический материал и не используется для текущего подсчёта. Его группы нельзя смешивать с данным снимком.

```sh
python tools/compare_reference_api.py
python tools/compare_reference_api.py --check
```

Для обновления сначала обновите снимок и вручную пересмотрите выводы по исходникам. Генератор не должен превращать несопоставленный метод в отсутствующую функцию.
