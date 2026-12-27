package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

internal fun showReleaseNotes(installed: Long, updated: Long, previous: Int, current: Int): Boolean =
    previous < current && (previous > 0 || updated > installed)

@Composable internal fun ReleaseNotes() {
    Column(Modifier.padding(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Что нового в ${BuildConfig.VERSION_NAME}", style = MaterialTheme.typography.titleLarge)
        Text("В «Клипах» дважды коснитесь видео, чтобы поставить лайк. Открывайте комментарии и сохраняйте ролики прямо из ленты.")
        Text("Теперь по умолчанию включена плавающая панель. Вернуть классическую можно в «Настройки → Приложение → Панель навигации».")
        Text("Для входа подойдут почта или имя пользователя. При регистрации видно, если имя или почта уже заняты.")
        Text("Смахните заголовок плеера вниз, чтобы свернуть его. Смахните вверх по кнопке очереди или текста, чтобы открыть её.")
        Text("Фотографии JPEG и PNG из файлов распознаются по расширению и в личных сообщениях остаются в чате.")
        Text("Видео в формате MP4 можно скачать в плеере и открыть без сети в разделе «Видео» → «Скачанные».")
        Text("В меню профиля можно добавить другой аккаунт и переключаться между сохранёнными аккаунтами.")
        Text("Видео можно смотреть в отдельном окне. Для видео и клипов доступны субтитры, если автор их добавил или включил распознавание речи.")
        Text("В плеере улучшена синхронизация текста и фоновое воспроизведение. Центр загрузок позволяет очистить список незавершённых загрузок.")
        Text("Ярлыки и виджеты открывают сообщения, друзей и уведомления. Счётчики включаются отдельно.")
        Text("В разделе «Данные и память» появились экономия трафика и очистка временных файлов по расписанию.")
        Text("На Android 11 и новее можно включить блокировку приложения. Автоматическая отправка отчётов о сбоях требует вашего согласия.")
    }
}

@Composable internal fun ReleaseNotice() {
    val context = LocalContext.current
    val prefs = context.getSharedPreferences("release-notes", Context.MODE_PRIVATE)
    val code = BuildConfig.VERSION_CODE
    var visible by remember(code) { mutableStateOf(runCatching {
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        showReleaseNotes(info.firstInstallTime, info.lastUpdateTime, prefs.getInt("seen", 0), code)
    }.getOrDefault(false)) }
    var open by remember { mutableStateOf(false) }
    fun dismiss() {
        prefs.edit().putInt("seen", code).apply()
        visible = false
    }
    if (visible) {
        Card(Modifier.fillMaxWidth().padding(horizontal = 12.dp)) {
            Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                TextButton(onClick = { open = true }, modifier = Modifier.weight(1f)) {
                    Text("Что нового в ${BuildConfig.VERSION_NAME}")
                }
                TextButton(onClick = { dismiss() }) { Text("Скрыть") }
            }
        }
        if (open) AlertDialog(onDismissRequest = { dismiss() },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) { ReleaseNotes() } },
            confirmButton = { TextButton(onClick = { dismiss() }) { Text("Понятно") } })
    }
}
