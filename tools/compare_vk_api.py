"""Compare user-supplied method names with locally documented REST routes.
This reports related capabilities, not wire/API compatibility or VK contracts.
"""
from pathlib import Path
import json, re, csv
from collections import Counter

root=Path(__file__).resolve().parents[1]
source=root/'docs/reference/vk-api-methods.txt'
methods=[s.strip() for s in source.read_text(encoding='utf-8-sig').splitlines() if re.fullmatch(r'\w+\.\w+',s.strip())]
notes={
'Account':'OAuth и отзыв доступа есть; аналог account.getAppPermissions отдельно не реализован.',
'Ads':'Рекламного кабинета, кампаний, аукциона и таргетингов нет.',
'AppWidgets':'Плагины представлены карточками и ссылками; динамических виджетов VK нет.',
'Apps':'Каталог, типы/категории, редакторы, страницы без кода и OAuth; игровых достижений/рейтингов API нет.',
'Board':'Раздел обсуждений использует wiki-материалы; ветки ответов и полноценный форум не реализованы.',
'Bugtracker':'Есть обращения поддержки; отдельный публичный багтрекер не реализован.',
'Calls':'Есть браузерные звонки и P2P-эфиры; это не совместимый Calls API.',
'CrowdCustomer':'Отдельная платформа распределённых заданий не реализована.',
'Database':'Справочники стран/городов/учебных заведений по контрактам VK отсутствуют.',
'Docs':'Загрузка и управление документами есть; загрузочный протокол отличается.',
'Donut':'Есть пожертвования/кошелёк; совместимость с подписками VK Donut не реализована.',
'Friends':'Друзья и заявки есть; модели и ответы отличаются от VK.',
'Gifts':'Есть подарки; контракты отличаются.',
'Groups':'Сообщества, роли, заявки, wiki, события, боты и Callback есть; не все методы VK.',
'LeadForms':'Рекламные лид-формы и CRM-доставка не реализованы.',
'Likes':'Лайки и реакции записей/комментариев есть; REST вместо likes.*.',
'LoyaltyTeen':'Отдельная программа лояльности не реализована.',
'Market':'Товарный каталог, корзина и товарные заказы не реализованы.',
'Messages':'Беседы, вложения, темы и расписание есть; сообщения REST/WebSocket, не VK Long Poll.',
'Newsfeed':'Лента, фильтры и интересы есть; ML-рекомендации не реализованы.',
'Notifications':'Центр уведомлений и настройки есть; без совместимости с VK.',
'Orders':'Кошелёк и покупки монет не заменяют товарный Orders API.',
'Pages':'Wiki с версиями и правами раздела есть; разметка/контракты отличаются.',
'PartnerStats':'Отчёты рекламных партнёров не реализованы.',
'Photos':'Загрузка, альбомы, комментарии и приватность есть; не все методы VK.',
'Podcasts':'Аудиозагрузка есть; отдельный каталог подкастов и эпизодов не реализован.',
'Polls':'Опросы встроены в записи; не самостоятельный совместимый объект polls.*.',
'PrettyCards':'Рекламные карусели PrettyCards не реализованы.',
'Search':'Поиск пользователей, сообществ и контента есть; контракт другой.',
'Secure':'Есть OAuth/PKCE, но группа Secure для внешних приложений не реализована.',
'Stats':'Есть статистика пользователя и кабинет автора; полного набора метрик VK нет.',
'Status':'Статус профиля есть; отдельные status.* отсутствуют.',
'Storage':'Произвольное key-value хранилище для мини-приложений не реализовано.',
'Store':'Есть отдельные подарки/эмодзи; общего Store API нет.',
'Stories':'Истории, просмотры и удаление есть; не все методы VK.',
'Translations':'API переводов приложений не реализован.',
'UserLinking':'Связывание идентификаторов по контрактам VK не реализовано.',
'Users':'Профили и настройки есть; пакетные/специальные методы требуют отдельной сверки.',
'Utils':'Полного набора служебных методов VK нет.',
'Video':'Загрузка, обработка, субтитры, прогресс, аудитория, P2P-эфиры; нет массовой серверной раздачи.',
'Wall':'Записи, комментарии, реакции, аудитория и расписание; рекламные stealth-публикации отсутствуют.',
'Widgets':'Встраиваемые внешние социальные виджеты не реализованы.',
}
# Explicit reviewed functional analogues. No assumption that unlisted methods are absent.
mapping={
'docs.get':('GET','/documents'),'docs.delete':('DELETE','/documents/{did}'),
'friends.add':('POST','/users/{id}/friend'),'friends.delete':('DELETE','/users/{id}/friend'),'friends.get':('GET','/users/{id}/friends'),'friends.getRequests':('GET','/friends/requests'),
'gifts.get':('GET','/users/{id}/gifts'),
'groups.create':('POST','/communities'),'groups.edit':('PATCH','/communities/{id}'),'groups.get':('GET','/communities'),'groups.getById':('GET','/communities/{id}'),'groups.getMembers':('GET','/communities/{id}/members'),'groups.join':('POST','/communities/{id}/join'),'groups.leave':('POST','/communities/{id}/leave'),'groups.editManager':('PUT','/communities/{id}/members/{userID}/role'),
'messages.send':('POST','/conversations/{id}/messages'),'messages.getHistory':('GET','/conversations/{id}/messages'),'messages.edit':('PUT','/conversations/{id}/messages/{mid}'),'messages.delete':('DELETE','/conversations/{id}/messages/{mid}'),'messages.getConversations':('GET','/conversations'),
'newsfeed.get':('GET','/feed'),'notifications.get':('GET','/notifications'),'notifications.markAsViewed':('POST','/notifications/read'),
'photos.get':('GET','/photos'),'photos.getAlbums':('GET','/photo-albums'),'photos.createAlbum':('POST','/photo-albums'),'photos.createComment':('POST','/photos/{id}/comments'),'photos.getComments':('GET','/photos/{id}/comments'),
'stories.get':('GET','/stories/feed'),'stories.delete':('DELETE','/stories/{id}'),'stories.getViewers':('GET','/stories/{id}/viewers'),
'users.get':('GET','/users/{id}'),'users.search':('GET','/search'),
'video.get':('GET','/users/{id}/videos'),'video.edit':('PATCH','/videos/{vid}'),'video.delete':('DELETE','/videos/{vid}'),
'wall.get':('GET','/users/{id}/posts'),'wall.getById':('GET','/posts/{id}'),'wall.post':('POST','/posts'),'wall.edit':('PATCH','/posts/{id}'),'wall.delete':('DELETE','/posts/{id}'),'wall.getComments':('GET','/posts/{id}/comments'),'wall.createComment':('POST','/posts/{id}/comments'),
}
spec=json.loads((root/'api/openapi.json').read_text(encoding='utf-8'))
rows=[]
for method in methods:
    match=mapping.get(method)
    if match:
        verb,path=match;path='/api/v1'+path
        if verb.lower() not in spec['paths'].get(path,{}):
            raise ValueError(f'Route for {method} missing: {verb} {path}')
    rows.append({'vk_method':method,'status':'Похожая функция' if match else 'Не сопоставлен по контракту','local_route':f'{verb} {path}' if match else ''})
counts=Counter(m.split('.')[0].lower() for m in methods)
groups=[{'name':name,'methods':counts[name.lower()],'note':note} for name,note in notes.items()]
out={'source':'Предоставленный пользователем api.txt, 26.11.2026','method_count':len(methods),'group_count':len(groups),'warning':'Это функциональное сопоставление. REST API socialnet не совместим с VK API. Названия без документации параметров не подтверждают эквивалентность. «Не сопоставлен» не означает автоматически «не реализован».','groups':groups,'methods':rows}
(root/'web/static/api-comparison.json').write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
with (root/'docs/VK_API_COMPARISON.csv').open('w',encoding='utf-8-sig',newline='') as f:
    writer=csv.DictWriter(f,fieldnames=list(rows[0]));writer.writeheader();writer.writerows(rows)
md=f"# Сопоставление с VK API\n\n{out['source']}. {len(methods)} методов, {len(groups)} групп.\n\n{out['warning']}\n\n| Группа | Методов | Состояние socialnet |\n| --- | ---: | --- |\n"
md+='\n'.join(f"| {g['name']} | {g['methods']} | {g['note']} |" for g in groups)
md+='\n\nПострочное сопоставление: [CSV](VK_API_COMPARISON.csv). Исходный список: [vk-api-methods.txt](reference/vk-api-methods.txt). Проверка маршрутов выполняется tools/compare_vk_api.py по api/openapi.json. Категории приложений взяты из предоставленных скриншотов; они не являются готовыми бизнес-модулями.\n'
(root/'docs/VK_API_COMPARISON.md').write_text(md,encoding='utf-8')
print(f'{len(methods)} methods, {len(groups)} groups, {sum(bool(r["local_route"]) for r in rows)} reviewed related routes')
