package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

@Composable
internal fun DeskSystem(desk: Desk, tab: DeskTab) {
    when (tab) {
        DeskTab.System, DeskTab.Maps -> {
            var page by remember { mutableStateOf(if (tab == DeskTab.Maps) "maps" else "system") }
            val pages = mapOf("system" to "Сервер", "android-runtime" to "Android", "maps" to "Карты")
            DeskChoices(pages, page) { page = it }
            DeskLoad(desk, "/admin/$page") { data ->
                DeskColumn {
                    if (page == "system") {
                        DeskCard {
                            Text("Состояние сервера", style = MaterialTheme.typography.titleLarge)
                            DeskFields(data, "started_at" to "Запуск", "database_ok" to "База доступна", "redis" to "Redis",
                                "websockets" to "WebSocket", "goroutines" to "Горутины", "requests" to "Запросы",
                                "errors_5xx" to "Ошибки 5xx", "mean_latency_ms" to "Задержка, мс")
                            Text("Память процесса · " + data.optLong("runtime_bytes") / 1048576 + " МБ")
                        }
                        data.optJSONObject("media_disk")?.let { disk ->
                            DeskCard {
                                Text("Медиахранилище", style = MaterialTheme.typography.titleMedium)
                                Text("Свободно " + disk.optLong("free") / 1048576 + " из " + disk.optLong("total") / 1048576 + " МБ")
                                if (disk.optBoolean("low")) Text("Мало места на диске", color = MaterialTheme.colorScheme.error)
                            }
                        }
                        DeskCard {
                            Text("Резервные копии", style = MaterialTheme.typography.titleMedium)
                            val backup = data.optJSONObject("backup")
                            mapOf("last_run_timestamp" to "Последний запуск", "last_success_timestamp" to "Восстановление проверено").forEach { (key, label) ->
                                val stamp = backup?.optLong(key) ?: 0
                                Text(label + " · " + (if (stamp > 0) feedDate(Instant.ofEpochSecond(stamp).toString()) else "нет данных"))
                            }
                        }
                    } else if (page == "android-runtime") {
                        DeskFields(data, "configured" to "Подключено", "status" to "Статус", "enabled" to "Включено",
                            "ready" to "Готово к запуску", "max_sessions" to "Лимит сеансов", "root_supported" to "Поддержка root")
                        data.optJSONObject("local_kvm")?.let { DeskFields(it, "available" to "Локальный KVM", "reason" to "Причина") }
                    } else DeskFields(data, "default_provider" to "Основной поставщик", "osm_enabled" to "OpenStreetMap",
                        "twogis_enabled" to "2ГИС", "yandex_enabled" to "Яндекс Карты")
                }
            }
        }
        DeskTab.Live -> DeskColumn {
            DeskLoad(desk, "/admin/live/health") { health ->
                DeskFields(health, "live" to "В эфире", "scheduled" to "Запланировано", "server_configured" to "Сервер настроен",
                    "media_reachable" to "Медиа доступны", "turn_configured" to "TURN", "note" to "Состояние")
            }
            Text("Лимиты подключений", style = MaterialTheme.typography.titleLarge)
            DeskLoad(desk, "/admin/communication-limits") { limits ->
                val labels = mapOf("call_speakers" to "Собеседники", "call_viewers" to "Зрители комнаты",
                    "peer_live_viewers" to "Зрители прямого эфира", "server_live_viewers" to "Зрители серверного эфира")
                val bounds = listOf(2..32, 1..128, 1..128, 0..100_000)
                var fields by remember { mutableStateOf(labels.keys.map { limits.field(it) }) }
                if (desk.can("system.manage")) {
                    labels.values.forEachIndexed { i, label ->
                        DeskInput(label + " · " + bounds[i].first + "–" + bounds[i].last, fields[i], 6) { raw ->
                            fields = fields.toMutableList().apply { this[i] = raw.filter(Char::isDigit) }
                        }
                    }
                    Text("Для серверного эфира ноль снимает ограничение приложения.")
                    Button({
                        val body = JSONObject()
                        labels.keys.forEachIndexed { i, name -> body.put(name, fields[i].toInt()) }
                        desk.ask("Применить лимиты к новым подключениям?\n" +
                            labels.values.mapIndexed { i, name -> name + " · " + fields[i] }.joinToString("\n"),
                            "system.manage", "/admin/communication-limits", body, "PUT")
                    }, enabled = fields.indices.all { (fields[it].toIntOrNull() ?: -1) in bounds[it] }) { Text("Сохранить лимиты") }
                } else DeskFields(limits, *labels.toList().toTypedArray())
            }
        }
        DeskTab.Recommendations -> DeskLoad(desk, "/admin/recommendations") { data ->
            DeskColumn {
                var mode by remember { mutableStateOf(data.field("mode")) }
                var rollout by remember { mutableIntStateOf(data.optInt("rollout")) }
                val modes = mapOf("balanced" to "Баланс", "recent" to "Свежие", "diverse" to "Разнообразие")
                Text("Режим · " + modes[mode] + " · доля аудитории $rollout %")
                if (desk.can("system.manage")) {
                    DeskChoices(modes, mode) { mode = it; if (it == "balanced") rollout = 0 }
                    if (mode != "balanced") Slider(rollout.toFloat(), { rollout = it.toInt() }, valueRange = 0f..100f)
                    Button({
                        desk.ask("Применить режим «" + modes[mode] + "» для $rollout % аудитории?", "system.manage",
                            "/admin/recommendations", deskBody("mode" to mode, "rollout" to rollout, "revision" to data.optLong("revision")), "PUT")
                    }, enabled = mode != data.field("mode") || rollout != data.optInt("rollout")) { Text("Применить") }
                }
            }
        }
        DeskTab.Releases -> AndroidRollout(desk)
        else -> Unit
    }
}

@Composable
private fun AndroidRollout(desk: Desk) {
    var channel by remember { mutableStateOf("release") }
    DeskChoices(mapOf("release" to "Релиз", "debug" to "Отладка"), channel) { channel = it }
    val path = "/admin/android-releases/$channel"
    DeskLoad(desk, path) { data ->
        DeskColumn {
            val apk = data.optJSONObject("current")
            val rollout = data.optJSONObject("rollout")
            if (apk != null) DeskCard {
                Text("Текущая версия", style = MaterialTheme.typography.titleLarge)
                DeskFields(apk, "versionName" to "Версия", "versionCode" to "Код", "minSdk" to "Минимальный SDK", "notes" to "Изменения")
                if (rollout != null) {
                    val paused = rollout.optBoolean("paused")
                    var percent by remember { mutableIntStateOf(rollout.optInt("percent")) }
                    DeskFields(rollout, "percent" to "Охват, %", "paused" to "Остановлено", "reports" to "Отчётов", "crashes" to "Сбоев")
                    Slider(percent.toFloat(), { percent = it.toInt() }, valueRange = 0f..100f)
                    val action = if (paused) "Возобновить раздачу" else if (percent == 0) "Остановить раздачу" else "Изменить охват"
                    Button({
                        desk.ask("$action · $channel · " + apk.field("versionName") + " · $percent %?", "releases.manage", "$path/rollout",
                            deskBody("sha256" to apk.field("sha256"), "revision" to rollout.optLong("revision"),
                                "resume" to paused, "percent" to percent), "PUT")
                    }, enabled = if (paused) percent > 0 else percent != rollout.optInt("percent")) { Text("$action · $percent %") }
                } else if (data.optBoolean("ecosystem")) Text("Раздачей управляет внешний каталог.")
            } else Text("Опубликованных версий пока нет.")
            data.optJSONObject("draft")?.let { draft ->
                DeskCard {
                    Text("Проверенный черновик", style = MaterialTheme.typography.titleMedium)
                    DeskFields(draft, "versionName" to "Версия", "versionCode" to "Код", "minSdk" to "Минимальный SDK")
                    Text("SHA-256 · " + draft.field("sha256"), style = MaterialTheme.typography.bodySmall)
                    var notes by remember { mutableStateOf("") }
                    var percent by remember { mutableIntStateOf(0) }
                    DeskInput("Описание обновления", notes, 280, 4) { notes = it }
                    Text("Начальная доля · $percent %")
                    Slider(percent.toFloat(), { percent = it.toInt() }, valueRange = 0f..100f)
                    listOf(false, true).forEach { discard ->
                        val label = if (discard) "Удалить черновик" else "Опубликовать для $percent %"
                        TextButton({
                            desk.ask("$label · $channel · " + draft.field("versionName") + "?", "releases.manage", "$path/publish",
                                deskBody("sha256" to draft.field("sha256"), "notes" to notes.trim(), "percent" to percent, "discard" to discard))
                        }, enabled = discard || notes.isNotBlank()) { Text(label) }
                    }
                }
            }
        }
    }
}
