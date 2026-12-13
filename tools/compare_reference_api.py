"""Reproduce the SocialNet reference comparison. --check validates generated files.

Pinned upstream schema and manual findings are separate inputs. No credentials
or network calls. A matching route is not proof of API contract compatibility.
"""
import argparse
import csv
import io
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LABELS = {
    'related': 'Есть близкая функция', 'partial': 'Частично',
    'gap': 'Аналог операции не найден', 'review': 'Нужна дополнительная сверка',
}
VERBS = {'get', 'post', 'put', 'patch', 'delete', 'head', 'options', 'trace'}


def read_json(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8-sig'))


def cell(value):
    return str(value).replace('|', '\\|').replace('\n', ' ')


def build():
    schema = read_json('docs/reference/reference-api-schema-5.199.json')
    review = read_json('docs/reference/reference-api-review.json')
    spec = read_json('api/openapi.json')
    names = [m['name'] for m in schema['methods']]
    if len(names) != len(set(names)) or set(names) != set(review['methods']):
        raise ValueError('Schema/review method coverage mismatch or duplicate method')
    counts = Counter(name.split('.')[0] for name in names)
    if set(counts) != set(review['groups']):
        raise ValueError('Schema/review group coverage mismatch')
    upstream = 'https://github.com/andrk774/socialnet/blob/master/docs/reference/reference-api-schema-5.199.json'
    snapshot = (ROOT / 'docs/reference/reference-api-schema-5.199.json').read_text(encoding='utf-8').splitlines()
    line_numbers = {}
    for i, line in enumerate(snapshot, 1):
        if line.startswith('      "name": '):
            method = json.loads(line.split(': ', 1)[1].rstrip(','))
            line_numbers[method] = i
            line_numbers.setdefault(method.split('.')[0], i)
    scopes = (ROOT / 'internal/httpapi/scopes.go').read_text(encoding='utf-8')
    block = scopes.split('var scopeRoutes = map[string][]string{', 1)[1].split('\n}\n', 1)[0]
    allowed = set(re.findall(r'"((?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /[^"\n]+)"', block))
    operations = sum(verb in VERBS for item in spec['paths'].values() for verb in item)
    groups = []
    for name in sorted(counts, key=str.lower):
        finding = review['groups'][name]
        for evidence in finding['evidence']:
            if not (ROOT / evidence).is_file():
                raise ValueError(f'Missing evidence: {evidence}')
        groups.append({
            'name': name, 'methods': counts[name], **finding,
            'note': f"Уже есть: {finding['available']} Что добавить: {finding['missing']}",
            'source_url': f'{upstream}#L{line_numbers[name]}',
        })
    rows = []
    for method in sorted(schema['methods'], key=lambda m: m['name'].lower()):
        name = method['name']
        group = name.split('.')[0]
        finding = review['methods'][name]
        status = finding['status']
        if status not in LABELS or not finding['note'].strip():
            raise ValueError(f'Invalid review for {name}')
        route = finding.get('route', '')
        if route:
            verb, path = route.split(' ', 1)
            if verb.lower() not in spec['paths'].get(path, {}):
                raise ValueError(f'Undocumented route for {name}: {route}')
        access = ('В allowlist; нужны scope и проверки объекта' if route in allowed
                  else 'Маршрут не разрешён стороннему API-токену' if route
                  else 'Отдельный маршрут не сопоставлен')
        rows.append({
            'reference_method': name, 'group': group, 'status_code': status,
            'status': LABELS[status], 'local_route': route, 'note': finding['note'],
            'third_party_access': access,
            'evidence': '; '.join(review['groups'][group]['evidence']),
            'source_url': f'{upstream}#L{line_numbers[name]}',
            'parameters': ', '.join(p['name'] for p in method.get('parameters', [])),
            'token_types': ', '.join(method.get('access_token_type', [])) or 'Не указан в схеме',
        })
    source = (f"Эталонная схема API {schema['api_version']}, commit {schema['commit'][:7]}; "
              f"аудит исходников SocialNet {review['socialnet_base_commit']} от {review['reviewed_on']}")
    warning = (
        'Это аудит исходников и функциональных аналогов, а не проверка всех методов в работающем сервисе. '
        'Портал разработчиков не удалось прочитать напрямую; опубликованная схема может отставать от портала. '
        'REST API SocialNet не совместим с API внешней платформы. Отсутствие одноимённого метода или маршрута в таблице '
        'не доказывает отсутствия пользовательского сценария. Один маршрут может заменять несколько методов источника. '
        + review['working_tree_note']
    )
    output = {
        'source': source, 'source_url': upstream,
        'reviewed_on': review['reviewed_on'], 'warning': warning,
        'method_count': len(rows), 'group_count': len(groups),
        'local_openapi_operations': operations, 'scope_allowlist_operations': len(allowed),
        'status_counts': dict(Counter(row['status_code'] for row in rows)),
        'groups': groups, 'methods': rows,
    }
    buffer = io.StringIO(newline='')
    writer = csv.DictWriter(buffer, fieldnames=list(rows[0]), lineterminator='\n')
    writer.writeheader()
    writer.writerows(rows)
    md = [
        '# Сопоставление API SocialNet с эталонной схемой', '',
        f"Проверено {review['reviewed_on']}. Основа SocialNet: `{review['socialnet_base_commit']}`. " + review['working_tree_note'], '',
        f"Каталог: **{len(rows)} методов, {len(groups)} группы** из [эталонной схемы API {schema['api_version']}]({upstream}), пакет `{schema['package_version']}`, commit `{schema['commit']}`.", '',
        warning, '',
        'Дополнение 8 декабря: в Bug Tracker добавлены исполнитель, приоритет, закрытые',
        'комментарии и уведомления; появился редактор локализации с проверкой и публикацией.',
        'См. [текущий отчёт и ограничения](reports/support-localization-2026-12-08.md).',
        'Права сторонних API-токенов перечислены в [отдельном руководстве](THIRD_PARTY_API.md).', '',
        '## Как читать результат', '',
        '- Проверены группы методов, параметры снимка источника, обработчики, модели и маршруты SocialNet. Приведённые файлы — основания выводов; они не являются доказательством успешного промышленного испытания.',
        '- «Есть близкая функция» означает похожий сценарий, а не равенство полей, лимитов, ошибок или прав. «Частично» указывает на конкретное отличие. «Аналог операции не найден» относится к проверенным исходникам и описанной операции, а не автоматически ко всему разделу.',
        '- Пустой маршрут означает, что точный REST-маршрут в этой строке не сопоставлен. Вывод о функции находится в колонке note и в обзоре группы.',
        '- Административные полномочия источника, инструменты сотрудников из видео 2017 года и внутренние API не раскрываются публичной схемой. Их нельзя восстановить по этому каталогу.',
        '- В этом снимке нет группы audio. Музыка SocialNet не считается отсутствующей и не оценивается по отсутствующей группе источника.', '',
        '## Что сделать в первую очередь', '',
        '| Приоритет | Направление | Конкретное дополнение |', '| --- | --- | --- |',
        '| P1 | Сообщения | Реакции, важные сообщения, отзываемые ссылки-приглашения, аватар беседы, отдельная выдача вложений и восстановление удалённого. |',
        '| P1 | Записи | Репост с исходным автором, закрепление, восстановление, редактирование комментария и открытие/закрытие комментариев. |',
        '| P1 | Фото | Отметки людей и подтверждение отметок, полноценное управление альбомами, управление комментариями и отдельная жалоба на фото. |',
        '| P1 | Видео | Видеоальбомы, отдельные комментарии к видео, выбранная автором миниатюра и oEmbed. |',
        '| P1 | Друзья и сообщества | Произвольные списки друзей, темы обсуждений, адреса/ссылки сообщества, несколько Callback-серверов. |',
        '| P1 | Bug Tracker | Исполнитель, приоритет, внутренние заметки и уведомления добавлены 8 декабря. Отдельные поля продукта/сборки и вложения остаются расширением. |',
        '| P2 | Реклама и монетизация | Действующий биллинг вместо тестового, ретаргетинг, пиксели, аудитории, лид-формы и подписки на авторов. |',
        '| P2 | Маркет | Варианты/SKU, свойства, альбомы, фото товара, отзывы и жалобы на товары. |',
        '| P2 | Платформа приложений | Изолированное KV-хранилище, виджеты сообщества, группы тестирования и согласия на уведомления приложения. |',
        '| P2 | API для разработчиков | Выбрать необходимые уже реализованные операции и безопасно открыть их через scopes, с тестами запрета и разграничения доступа. |', '',
        'P1 — основные пользовательские сценарии и инструменты сопровождения; P2 — расширения платформы; P3 — специальные возможности по потребности. Это предлагаемая очерёдность, не список автоматически разрешённых изменений.', '',
        '## Покрытие API для сторонних приложений', '',
        f"В локальном OpenAPI описано **{operations} HTTP-операций**, включая внутренние и административные. В `scopeRoutes` перечислено **{len(allowed)} разрешённых шаблонов операций** для API-токенов. Эти числа не сопоставимы напрямую с числом методов источника и не дают процент готовности.", '',
        'Например, получение фотоальбомов, изменение/удаление сообщения и управление рекламой присутствуют в приложении, но соответствующие маршруты не включены в allowlist сторонних API-токенов. Это может быть намеренным ограничением, а не дефектом. Разрешение scope не отменяет проверки владельца, аудитории, роли и дополнительных ограничений бота. Основание: [scopes.go](../internal/httpapi/scopes.go) и [OpenAPI](../api/openapi.json).', '',
        '## Все группы', '',
        '| Группа | Методов | Уже реализовано в SocialNet | Что отсутствует или неполно |',
        '| --- | ---: | --- | --- |',
    ]
    for group in groups:
        md.append(f"| [{group['name']}]({group['source_url']}) | {group['methods']} | {cell(group['available'])} | {cell(group['missing'])} |")
    md += ['', '## Основания по исходникам', '']
    for group in groups:
        links = ', '.join(f'[{path}](../{path})' for path in group['evidence'])
        md.append(f"- **{group['name']}**: {links}.")
    md += ['', '## Неопределённости', '']
    pending = [row for row in rows if row['status_code'] == 'review']
    if pending:
        md += ['Следующие операции пока не отнесены к отсутствующим: требуется уточнить отдельное согласие и права сообщества. Остальные строки также не означают контрактной совместимости.', '']
        md.extend(f"- `{r['reference_method']}` — {r['note']}" for r in pending)
    else:
        md.append('Построчная классификация завершена; точное совпадение параметров, лимитов и поведения не заявляется.')
    md += ['', '## Полный построчный список и воспроизведение', '',
        '- [CSV: все методы, параметры, типы токенов, выводы, маршруты и основания](API_FEATURE_COMPARISON.csv).',
        '- [Снимок официальной схемы](reference/reference-api-schema-5.199.json) и [лицензия MIT](reference/REFERENCE_SCHEMA_LICENSE.txt).',
        '- [Результаты ручной сверки](reference/reference-api-review.json). Генератор проверяет полноту, существование файлов и явно сопоставленных маршрутов; он не выполняет анализ поведения автоматически.',
        '- Старый [список названий](reference/reference-api-methods.txt) сохранён как исторический материал и не используется для текущего подсчёта. Его группы нельзя смешивать с данным снимком.', '',
        '```sh', 'python tools/compare_reference_api.py', 'python tools/compare_reference_api.py --check', '```', '',
        'Для обновления сначала обновите снимок и вручную пересмотрите выводы по исходникам. Генератор не должен превращать несопоставленный метод в отсутствующую функцию.', '',
    ]
    return {
        'docs/API_FEATURE_COMPARISON.md': '\n'.join(md).encode('utf-8'),
        'docs/API_FEATURE_COMPARISON.csv': buffer.getvalue().encode('utf-8-sig'),
        'web/static/api-comparison.json': (json.dumps(output, ensure_ascii=False, indent=2) + '\n').encode('utf-8'),
    }, output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    files, output = build()
    for name, content in files.items():
        path = ROOT / name
        if args.check:
            if not path.is_file() or path.read_bytes() != content:
                raise SystemExit(f'Out of date: {name}')
        else:
            path.write_bytes(content)
    print(f"{output['method_count']} methods, {output['group_count']} groups; "
          f"{output['local_openapi_operations']} OpenAPI operations, "
          f"{output['scope_allowlist_operations']} scoped routes; "
          f"{output['status_counts'].get('review', 0)} explicitly unresolved comparisons")


if __name__ == '__main__':
    main()
