"""Build a local, script-free report from the captures of release_compare.py."""
from html import escape
from urllib.parse import quote

SIDES = {'baseline': 'Предыдущая версия', 'candidate': 'Текущая версия'}
SUITES = {'music-player': 'Плеер', 'chat-design': 'Чат'}
LABELS = {
    'ai': 'Помощник', 'chat': 'Переписка', 'attachments': 'Вложения', 'menu': 'Меню',
    'services': 'Сервисы', 'stickers': 'Стикеры', 'topics': 'Темы', 'video': 'Видео',
    'voice': 'Голосовое сообщение', 'mobile': 'телефон', 'desktop': 'компьютер',
    'light': 'светлая тема', 'dark': 'тёмная тема', 'music': 'Музыка', 'full': 'плеер',
    'queue': 'очередь', 'animation': 'анимация', 'selection': 'выбор', 'settings': 'настройки',
    'failure': 'Место сбоя'
}
STYLE = """
*{box-sizing:border-box}body{max-width:1100px;padding:20px;margin:auto;background:#f4f7fa;overflow-wrap:anywhere;
color:#1b2941;font:16px/1.45 system-ui,sans-serif}a{color:#165a9e}h1{font-size:clamp(26px,4vw,40px)}
h1,h2,h3{line-height:1.2}h2{margin-top:34px}p{max-width:78ch}article,section{padding:16px;
margin:14px 0;background:white;border:1px solid #dae3ee;border-radius:16px}
table{font-variant-numeric:tabular-nums;width:100%;border-collapse:collapse}td,th{text-align:left;
padding:9px 4px;border-bottom:1px solid #eff2f7;overflow-wrap:anywhere}
b{color:#08705d}em{color:#a02d24;font-style:normal;font-weight:650}figure{margin:0;min-width:0}
figcaption,small{color:#50617a}figcaption{margin-bottom:8px}img{display:block;max-width:100%;
max-height:560px;margin:auto;background:#edf0f5;border-radius:8px;object-fit:contain}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}summary{padding:10px 0;cursor:pointer}
nav{display:flex;gap:18px;flex-wrap:wrap}article h3{margin:0 0 12px}
@media(max-width:530px){body{padding:8px;font-size:14px}section,article{padding:10px}.pair{gap:6px}}
@media(prefers-color-scheme:dark){body{background:#101928;color:#eff4fc}article,section{background:#17263b;
border-color:#344961}td,th{border-color:#344961}a{color:#8cc4ff}b{color:#65e2c1}em{color:#ffaca8}
figcaption,small{color:#b6c9e1}}
"""


def review_pairs(directory):
    from PIL import Image, ImageChops
    rows = []
    for key in SUITES:
        files = {s: {p.name for p in (directory/s/key).glob('*.png')} for s in SIDES}
        for name in sorted(set.union(*files.values())):
            absent = [s for s in SIDES if name not in files[s]]
            row = dict(suite=key, file=name, missing=absent)
            if absent:
                row['status'] = 'Нет пары'
            else:
                with Image.open(directory/'baseline'/key/name) as a, Image.open(directory/'candidate'/key/name) as b:
                    if a.size != b.size:
                        row['status'] = 'Разные размеры'
                    else:
                        delta = ImageChops.difference(a.convert('RGBA'), b.convert('RGBA'))
                        row['status'] = 'Есть отличия' if any(t[1] for t in delta.getextrema()) else 'Совпадают'
            rows.append(row)
    return rows


def write_review(root, data):
    android = data['android']
    web = data['web']
    success = data['passedSelectedChecks']
    html = ['<!doctype html><html lang="ru"><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<title>SocialNet · Сравнение версий</title><style>', STYLE, '</style><body>',
            '<header><small>MANGO / SOCIALNET</small><h1>Сравнение версий</h1>',
            '<b>Выбранные проверки пройдены</b>' if success else '<em>Проверки выявили расхождения</em>',
            '</header><h2>Android</h2><section><table><thead><tr><th>Раздел</th>']
    for side in SIDES:
        apk = android[side]
        html.append(f"<th>{escape(apk['version'])} ({apk['code']})</th>")
    html.append('</tr></thead><tbody>')
    for label, (before, after, total) in android['coverage'].items():
        html.append(f'<tr><td>{escape(label)}</td><td>{before} из {total}</td><td>{after} из {total}</td></tr>')
    html.append('</tbody></table><p>Сравниваются подписи интерфейса в коде APK. '
                'Поведение на телефоне этой проверкой не подтверждается.</p>')
    if not android['versionIncreased']:
        html.append('<em>Код новой версии должен быть больше предыдущего.</em>')
    for field, label in [('added','Добавлены'),('lost','Исчезли'),('missing','Отсутствуют в новой версии')]:
        if android[field]:
            html.append('<p>'+label+' · '+escape(' · '.join(android[field]))+'</p>')
    html.append('<a href="result.json">Полные результаты и SHA-256</a></section>')
    if 'androidTests' in data:
        tests = data['androidTests']
        html.append('<h2>Проверки исходников Android</h2><section>')
        html.append('<b>Пройдены</b>' if tests['passed'] else '<em>Проверить результаты</em>')
        html.append(f'<p>Предыдущая версия — {tests["baseline"]}. Текущая — {tests["candidate"]}. '
                    f'Общих тестов по названию — {tests["common"]}.</p>')
        for field, label in [('removed','Потеряны тесты'),('missingSuites','Нет обязательных наборов'),
                             ('baselineFailedOrSkipped','Сбои или пропуски в предыдущей версии'),
                             ('candidateFailedOrSkipped','Сбои или пропуски в текущей версии'),
                             ('added','Новые тесты')]:
            if tests[field]:
                html.append(f'<details><summary>{label} · {len(tests[field])}</summary><ul>')
                html.extend('<li>'+escape(name)+'</li>' for name in tests[field])
                html.append('</ul></details>')
        html.append('</section>')
    if web:
        rows = data['screens']
        count = sum(not r['missing'] for r in rows)
        changed = sum(r['status'] in ('Есть отличия','Разные размеры') for r in rows)
        html += ['<h2 id="screens">Веб-версия</h2>',
                 f'<p>Пар снимков — {count}. Различаются — {changed}. Без пары — {len(rows)-count}. '
                 'Разница может возникать из-за анимации или времени на экране. Нажмите на снимок для увеличения.</p>',
                 '<nav><a href="#music-player">Плеер</a><a href="#chat-design">Чат</a>',
                 '<a href="#diff">Только различия</a></nav>',
                 '<details id="diff"><summary>Перейти к отличающимся экранам</summary>']
        for index, row in enumerate(rows):
            if row['status'] != 'Совпадают':
                html.append(f'<p><a href="#screen-{index}">{escape(row["file"])}</a> · {row["status"]}</p>')
        html.append('</details>')
        for key, title in SUITES.items():
            html.append(f'<h2 id="{key}">{title}</h2><section>')
            for side, label in SIDES.items():
                test = web[side][key]
                status = '<b>Пройдено</b>' if test['ok'] else '<em>Сбой</em>'
                if test.get('step'):
                    status += f' · test-{key}.cjs, строка {test["step"]}'
                if test.get('error') == 'timeout':
                    status += ' · Превышено время ожидания'
                html.append(f'<p>{label} · {status} · <a href="{side}/{key}/test.log">Журнал</a></p>')
            html.append('</section>')
            for index, row in enumerate(rows):
                if row['suite'] != key:
                    continue
                name = row['file']
                title = ' · '.join(LABELS.get(x,x) for x in name[:-4].split('-'))
                html.append(f'<article id="screen-{index}"><small>{row["status"]}</small>'
                            f'<h3>{escape(title)}</h3><div class="pair">')
                for side,label in SIDES.items():
                    url = f'{side}/{key}/{quote(name)}'
                    html.append(f'<figure><figcaption>{label}</figcaption>')
                    if side in row['missing']:
                        html.append('<em>Нет снимка</em>')
                    else:
                        html.append(f'<a href="{url}"><img loading="lazy" src="{url}" alt="{escape(title)}"></a>')
                    html.append('</figure>')
                html.append('</div><a href="#screens">К сравнению</a></article>')
    html.append('</body></html>')
    (root/'index.html').write_text('\n'.join(html), encoding='utf8')
