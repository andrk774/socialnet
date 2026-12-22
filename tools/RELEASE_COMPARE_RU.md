# Сравнение сборок SocialNet перед выпуском

`tools/release_compare.py` проверяет название пакета, рост versionCode, целостность APK и 15 подписей интерфейса в DEX. Утрата подписи требует проверки, включая возможное переименование. Строка в пакете сама по себе не доказывает работоспособность кнопки.

Для сравнения используйте две доверенные локальные копии проекта и полученные из них APK. Для каждой копии в отдельном чистом каталоге `android-native` запустите Gradle. В старом дереве будут выполнены только существующие классы. Для текущего обязательны все 14. Подготовьте Python 3.11 или новее, Pillow, AAPT2, Android SDK, Node.js, Playwright и Chromium. Для полностью локального запуска Robolectric можно передать Gradle флаг `-ProbolectricSdkDir=/путь/к/локальным/jar` с библиотеками Android 15 и 16.

```bash
bash gradlew -PsocialnetStartupTests=true :app:testDebugUnitTest \
  --tests '*.MusicStatusBarTest' --tests '*.MusicPanelsTest' --tests '*.PlayerPanelTest' \
  --tests '*.ChatHistoryPanelTest' --tests '*.ReactionUpdateTest' --tests '*.DirectoryFiltersTest' \
  --tests '*.UpdatePolicyTest' --tests '*.UpdateDeliveryTest' --tests '*.MusicKaraokeTest' \
  --tests '*.PlayerAnimationTest' --tests '*.MusicArtworkTest' --tests '*.ChatParityTest' \
  --tests '*.MusicSpectrumTest' --tests '*.ChatMessagePolicyTest'
```

В корне нового дерева укажите пути к предыдущему дереву в `OLD`, к APK в `OLD_APK` и `NEW_APK`, к исполняемому файлу в `AAPT2`, к новому каталогу результатов в `REPORT`. Значение `PLAYWRIGHT_MODULE` должно быть абсолютным путём к установленному модулю, поскольку сценарии запускаются во временной папке. При использовании системного Chromium задайте `CHROME_PATH`.

```bash
export PLAYWRIGHT_MODULE="$(node -p "require.resolve('playwright')")"
python3 tools/release_compare.py "$OLD_APK" "$NEW_APK" --aapt "$AAPT2" \
  --web-base "$OLD/web/static" --web-current web/static \
  --junit "$OLD/android-native/app/build/test-results/testDebugUnitTest" \
          android-native/app/build/test-results/testDebugUnitTest \
  --report "$REPORT"
```

В каталоге появятся `index.html`, `result.json`, журналы и снимки обеих версий. В HTML можно раскрыть список отличий и увеличить снимки. Перед сравнением сценарии используют локальный сервер, синтетические записи и один набор тестов для обоих деревьев. При ошибке браузерного шага сценарий пытается сохранить `failure.png`, а отчёт показывает строку теста, если она есть в стеке. Изменение пикселей требует просмотра. Сбой теста, отсутствие пары, снижение кода версии, исчезновение контрольной строки или Android-теста дают ненулевой код завершения. В режиме без `--junit` или `--web-base` результат учитывает только запрошенные этапы.

Для контроля перед подготовкой обновления добавьте `--comparison "$REPORT/result.json"` к существующему вызову `android-native/prepare-update.py`. С этим флагом скрипт до копирования файла проверит прохождение всех трёх этапов, версию и SHA-256 конкретного APK. Для подписанного APK нужно повторить сравнение, так как подпись меняет байты. Прежняя команда без флага сохранена. Отчёт локальный, его происхождение и соответствие исходников сборкам должны контролироваться процессом сборки. Скрипт не проверяет сертификат Android и не отправляет файлы на сервер.

После локальных тестов на телефоне остаются проверка установки поверх предыдущего выпуска, проигрывание реальных треков и индикация в системной строке состояния на конкретной версии One UI.
