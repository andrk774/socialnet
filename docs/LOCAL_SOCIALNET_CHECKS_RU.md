# Проверки SocialNet после сравнения с VK

Стенд работал на синтетических учётных записях в отдельном PostgreSQL. Не используйте рабочую базу для тестов пакета httpapi. Они пересоздают схему public. Все сетевые службы стенда слушали локальные адреса или Unix-сокеты. Публикация, перенос рабочих данных и денежные операции не выполнялись.

## Результат повторного прогона

| Проверка | Результат |
|---|---|
| Целевые сценарии Go и интеграционные тесты | 22 из 22, без пропусков |
| Дополнительные сценарии Chromium | 5 из 5. Истории, настройки, клипы, чаты, каталог и навигация. В этих сценариях использованы тестовые ответы API. |
| Android TV | 4 модульных теста, Android Lint без замечаний, отладочный APK и подпись APK Signature Scheme v2 |
| iOS | Разбор трёх файлов Swift, чтение Info.plist и project.yml. Тесты XCTest не запускались. |

Для прогона Go с настроенными локальными службами и включёнными флагами использовалась следующая выборка. В эти 22 проверки входят четыре браузерных теста. Они охватывают звонок, ТВ, выплату и перевод. Дополнительные пять сценариев запускались отдельно.

```sh
go test -count=1 -v ./internal/httpapi -run '^Test(AssistantFilePermissions|AssistantFileUpload|CommunityPaymentBrowser|CreatorProducts|RecommendedFeed|CommunityExtractEvidence|MangoSocialPilot|MobileParameters|MobileLoginProofReplayRevocation|Music|OpenAPICoversRoutes|SearchMeilisearch|TranslationAsset|RealCaptionTranslation|TURNSettings|TVPairQueueAndKaraoke|TVBrowser|Wallet|WalletConcurrency|CommunityWallet|FrontendServing|CallsBrowser)$'
```

## Перевод субтитров в браузере

В браузерах с нативным Translator API можно выбрать язык оригинала и запросить перевод на русский. Дополнительный вариант поддерживает английские субтитры. Он работает внутри отдельного Web Worker через Transformers.js 2.17.2 и ONNX Runtime Web. Без локального пакета и без Translator API остаётся оригинал. Настройка относится к панели расшифровки, звуковая дорожка не меняется.

Для отдельной локальной установки нужны Python 3.11+, curl и существующая родительская папка. Каталог назначения должен быть новым, вне web. Из корня проекта выполните

```sh
python3 tools/install_translation.py ../socialnet-en-ru
python3 tools/install_translation.py --check ../socialnet-en-ru
export SOCIAL_TRANSLATION_DIR="$PWD/../socialnet-en-ru"
```

Не включайте каталог модели в Git и контекст сборки Docker. Для контейнера используйте отдельное подключение только для чтения и задайте переменную с путём внутри контейнера до запуска API. Не меняйте файлы во время работы. Для отключения уберите переменную и перезапустите локальный процесс.

Установщик проверяет SHA-512 архива npm и SHA-256 девяти ресурсов из встроенного перечня. При старте API проверяет перечень заново. Если хотя бы один файл отсутствует или изменён, модель не предлагается. Параметр доступности проверяется через GET /static/language/available.json. Файлы модели не входят в предварительное кеширование PWA. Разрешение WebAssembly выдано отдельному воркеру. Загрузка пакета в браузер занимает около 130 МБ при первом запросе. Для перевода нужен дополнительный запас оперативной памяти.

В тесте Chromium изначально не запрашивал веса. После нажатия кнопки английские реплики «Hello, world!» и «I love music.» превратились в «Привет, мир!» и «Я люблю музыку.». Возврат к оригиналу и переход на 6 с сработали. Тест отклонял внешние запросы. Две фразы не дают оценки качества на длинных записях. Большие файлы, низкая память, мобильный браузер и медленная связь требуют отдельной проверки.

Перед распространением пакета проверьте условия модели [Xenova/opus-mt-en-ru](https://huggingface.co/Xenova/opus-mt-en-ru/tree/e050376e960175e8ddc5cff85025dc8436cddd68), исходных весов [Helsinki-NLP](https://huggingface.co/Helsinki-NLP/opus-mt-en-ru), Transformers.js и ONNX Runtime, включите уведомления об авторстве и лицензиях. В исходниках сохранены только хеши, установщик и код интеграции.

## Отдельная проверка перевода, распознавания и пересказа

Запустите из корня SocialNet после установки проверенного пакета EN → RU.
Нужны Go, Node.js с Playwright, Chromium, PostgreSQL с `initdb` и `pg_ctl`,
FFmpeg, Tesseract с языками rus и eng, а также `whisper-cli` в PATH.
Запускайте под обычным пользователем. Сценарий создаёт временный PostgreSQL
с локальным сокетом и игнорирует внешний `TEST_DATABASE_URL`.

```sh
export SOCIAL_SUMMARY_WHISPER_MODEL=/path/to/whisper-model.bin
export SOCIAL_ASSISTANT_FIXTURES=/path/to/fixtures
bash scripts/test-video-media.sh
```

В папке примеров ожидаются `photo.png` со строкой «Запуск проекта 21 мая»
и `jfk.wav` из тестовых примеров whisper.cpp. Сценарий соединяет слайд и звук
в 11-секундный MP4. Можно передать готовый ролик с тем же содержимым через
`SOCIAL_TEST_SUMMARY_MP4`. Обычная видеозаглушка с одноцветным кадром
не подходит для проверки распознавания надписи.

Тесты проверяют целостность пакета, перевод и возврат к оригиналу, распознавание
текста и речи, ограничение доступа к звуку и извлечение текста при пустом ответе
тестового ИИ-шлюза. Пропуск любой из четырёх проверок завершает сценарий с ошибкой.

## Повторение проверок

Укажите TEST_DATABASE_URL одноразового PostgreSQL. Для браузерных тестов нужны Chromium, Node.js и Playwright. Переменная CHROME_PATH задаёт путь к Chromium. Флаги включают тесты, которые без локальных зависимостей могут пропускаться. Проверяйте строки PASS и SKIP в выводе каждой команды.

```sh
TEST_LOCAL_CAPTIONS=1 TEST_COMMUNITY_PAYMENT_BROWSER=1 TEST_TV_BROWSER=1 \
go test -v -count=1 ./internal/httpapi -run '^Test(RealCaptionTranslation|TranslationAsset|CommunityPaymentBrowser|CommunityWallet|WalletConcurrency|TVBrowser|TVPairQueueAndKaraoke|MobileParameters|MobileLoginProofReplayRevocation)$'
```

- В тесте выплаты владелец сообщества подтвердил перевод тестовому участнику. После серверного ответа 201 браузер потерял соединение. Повтор с тем же ключом получил 200, баланс сообщества уменьшился с 60 до 45, получателю поступило 15 внутренних монет. Проверены отказ от подтверждения и доступ по ролям. Если вкладка перезагружена, сначала проверьте баланс и историю. Повтор с тем же ключом предусмотрен в рамках текущей формы.
- В TestTVBrowser два окна Chromium прошли подключение, подтверждение на ТВ, очередь, MP3, синхронный текст, паузу, переключение и отключение. Это проверка веб-клиентов. Нативные клиенты описаны в [Android TV](../android-native/tv/README.md) и [iOS](../ios-native/README.md).
- Для TestCallsBrowser установите TEST_RELAY_ONLY=1, CALLS_TURN_URL с адресом временного coturn и параметром transport=tcp, а также согласованный с ним временный CALLS_TURN_SECRET. Обе стороны использовали выбранные пары relay и получали аудио и видео. Проверены отключение микрофона, камеры, завершение и отклонение вызова. Для отдельного медиатеста задайте TURNSERVER с путём к локальному coturn и запустите `TURN_TEST_TRANSPORT=tcp node web/tools/test-turn-media.cjs`. Прямой UDP в управляемом Chromium не проверен. В тесте Pion передача через UDP проверена локально.
- TestSearchMeilisearch проверяет опечатки и видимость материалов до обновления индекса. TEST_MEILI_URL и TEST_MEILI_KEY должны относиться только к одноразовому экземпляру Meilisearch. Использована версия 1.60.0.
- TestMangoSocialPilot с MANGO_GATEWAY_TEST=1, локальным MANGO_AI_GATEWAY_URL и временным файлом MANGO_AI_GATEWAY_KEY_FILE проверил шлюз, доступ администратора, отказ обычному пользователю, квоту, создание текста и ответ по документу сообщества с локальной моделью. Этого недостаточно для оценки качества всех мини-приложений.
- TestAssistantFileUpload использовал SOCIAL_ASSISTANT_FIXTURES с text.pdf, scan.pdf, photo.png, jfk.wav и sample.mp4, Tesseract с русским и английским языками, ffmpeg и whisper.cpp с локальными весами SOCIAL_SUMMARY_WHISPER_MODEL. Получены ожидаемые фразы в пяти случаях. Это проверка извлечения из файлов, без измерения точности русской речи в шуме.
