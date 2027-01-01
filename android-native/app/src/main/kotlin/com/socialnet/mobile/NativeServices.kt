package com.socialnet.mobile

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONObject
import java.net.URLEncoder

internal data class ServiceEntry(
    val path: String, val name: String, val category: String, val description: String,
    val kind: String = "builtin", val published: Boolean = true
) {
    fun matches(query: String) = listOf(name, category, description).any { it.contains(query.trim(), true) }
}

internal enum class ServiceList(val title: String, val kind: String = "") {
    ALL("Каталог"), MY("Мои"), FAVORITES("Избранное"), GAMES("Игры", "game"),
    APPS("Приложения", "miniapp"), PLUGINS("Плагины", "plugin")
}

internal fun directoryPath(tab: ServiceList, query: String, category: String): String {
    val view = if (tab == ServiceList.MY) "all" else "catalog"
    fun encoded(text: String) = URLEncoder.encode(text.trim(), "UTF-8")
    return "/app-directory?view=$view&kind=${tab.kind}&q=${encoded(query)}&category=${encoded(category)}"
}

// Only the local listing page can resolve a launch URL and request any additional permissions.
internal fun serviceEntry(row: JSONObject): ServiceEntry? {
    val id = row.optLong("id")
    val name = row.optString("name").trim()
    val kind = row.optString("kind")
    if (id <= 0 || name.isEmpty() || kind !in setOf("miniapp", "game", "plugin")) return null
    return ServiceEntry("mini-apps/$id", name, row.optString("category"), row.optString("description"),
        kind, row.optBoolean("published"))
}

internal fun serviceFavoriteKey(owner: Long): String {
    require(owner > 0)
    return "services-${BuildConfig.SERVER_URL.hashCode()}-$owner"
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeServices(
    api: SocialnetApi, section: String, onBack: () -> Unit, onMesh: (() -> Unit)? = null,
    onConversation: ((Long) -> Unit)? = null
) {
    val context = LocalContext.current
    key(api, section) {
        if (section == "nearby" && onMesh != null) {
            BackHandler(onBack = onBack)
            NativeNearby(api, onMesh, onConversation)
        } else {
            Scaffold(topBar = {
                TopAppBar(title = { Text(if (section == "nearby") "Люди рядом" else "Сервисы") },
                    navigationIcon = { IconButton(onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") } },
                    actions = { TextButton({ openSiteSection(context, section.substringBefore('?')) }) { Text("На сайте") } })
            }) { insets ->
                Box(Modifier.padding(insets).consumeWindowInsets(insets).fillMaxSize().padding(horizontal = 16.dp)) {
                    if (section == "nearby") NativeNearby(api, onMesh, onConversation)
                    else ServiceDirectory(api, section == "services?tab=game")
                }
            }
        }
    }
}

@Composable
private fun ServiceDirectory(api: SocialnetApi, games: Boolean) {
    val context = LocalContext.current
    var tab by remember { mutableStateOf(if (games) ServiceList.GAMES else ServiceList.ALL) }
    var owner by remember { mutableLongStateOf(0L) }
    var favorites by remember { mutableStateOf(emptySet<String>()) }
    var disabled by remember { mutableStateOf(setOf("assistant", "ads")) }
    var categories by remember { mutableStateOf(emptyMap<String, List<String>>()) }
    var query by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    var remote by remember { mutableStateOf(emptyList<ServiceEntry>()) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf("") }
    var profileError by remember { mutableStateOf(false) }
    val prefs = remember { context.getSharedPreferences("directory-favorites", Context.MODE_PRIVATE) }
    val sync = remember(context) { MobileSync.get(context) }

    LaunchedEffect(api, retry) {
        try {
            val user = api.request("/users/me", allowOffline = false).getLong("id")
            if (sync.api !== api) return@LaunchedEffect
            favorites = prefs.getStringSet(serviceFavoriteKey(user), emptySet()).orEmpty().toSet()
            owner = user
            profileError = false
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { profileError = true }
        suspend fun fetch(path: String): JSONObject? = try {
            api.request(path, allowOffline = false)
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { null }
        val hidden = fetch("/client-config")?.optJSONObject("network")?.optJSONObject("design")?.optJSONArray("disabled")
        disabled = buildSet {
            if (hidden != null) for (i in 0 until hidden.length()) add(hidden.optString(i))
            if (fetch("/ai/status")?.optBoolean("text") != true) add("assistant")
            if (fetch("/ads/settings")?.optString("mode") != "test") add("ads")
        }
        val data = fetch("/app-directory/categories") ?: return@LaunchedEffect
        categories = data.keys().asSequence().associateWith { kind ->
            val values = data.getJSONArray(kind)
            (0 until values.length()).map { values.getString(it) }
        }
    }

    val endpoint = directoryPath(tab, query, category)
    LaunchedEffect(api, endpoint, retry, if (tab == ServiceList.FAVORITES) favorites else null) {
        remote = emptyList()
        loading = true
        error = ""
        try {
            if (query.isNotBlank()) delay(300)
            val entries = if (tab == ServiceList.FAVORITES) {
                // Catalog pages are limited to 100 results. Revalidate saved apps by ID.
                val saved = mutableListOf<ServiceEntry>()
                for (path in favorites) {
                    val id = path.removePrefix("mini-apps/").toLongOrNull()?.takeIf { it > 0 } ?: continue
                    try {
                        val row = api.request("/app-directory/$id", allowOffline = false)
                        serviceEntry(row)?.takeIf { it.path == path }?.let { saved.add(it) }
                    } catch (e: ApiFailure) {
                        if (e.status != 403 && e.status != 404) throw e
                    }
                }
                saved
            } else api.request(endpoint, allowOffline = false).objectItems().mapNotNull(::serviceEntry)
            remote = entries
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { error = mobileOperationError(e) }
        finally { loading = false }
    }

    val builtins = socialServices.filter { it.path !in disabled }
    val static = when (tab) {
        ServiceList.ALL, ServiceList.FAVORITES -> builtins
        ServiceList.GAMES -> builtins.filter { it.kind == "game" }
        else -> emptyList()
    }
    val options = (static.map { it.category } +
        if (tab.kind.isEmpty()) categories.values.flatten() else categories[tab.kind].orEmpty()).distinct().sorted()
    val rows = (static + remote).filter { item ->
        (category.isEmpty() || item.category == category) && item.matches(query) &&
            (tab != ServiceList.FAVORITES || item.path in favorites)
    }.distinctBy { it.path }
    Column(Modifier.fillMaxSize()) {
        SocialSearch(query, { query = it.withinLimit(100) }, "Найти сервис или игру", Modifier.fillMaxWidth())
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ServiceList.entries.forEach { option ->
                FilterChip(tab == option, { tab = option; category = "" }, label = { Text(option.title) })
            }
        }
        var chooseCategory by remember { mutableStateOf(false) }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) {
                TextButton({ chooseCategory = true }) {
                    Text(category.ifBlank { "Все категории" })
                    Icon(Icons.Outlined.ExpandMore, null)
                }
                SocialDropdownMenu(chooseCategory, { chooseCategory = false }) {
                    (listOf("") + options).forEach { value ->
                        SocialDropdownMenuItem(text = { Text(value.ifBlank { "Все категории" }) },
                            onClick = { chooseCategory = false; category = value })
                    }
                }
            }
            IconButton({ retry++ }, enabled = !loading) { Icon(Icons.Outlined.Refresh, "Обновить каталог") }
        }
        if (loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
        if (profileError) Text("Для избранного нужно обновить профиль.", color = MaterialTheme.colorScheme.error)
        if (tab == ServiceList.FAVORITES) Text("Сохранено на этом устройстве", style = MaterialTheme.typography.labelMedium)
        LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!loading && rows.isEmpty() && error.isEmpty()) item {
                Text(when {
                    query.isNotBlank() || category.isNotEmpty() -> "Ничего не нашлось. Измените поиск или категорию."
                    tab == ServiceList.FAVORITES -> "Нажмите на звезду у нужного сервиса."
                    tab == ServiceList.MY -> "Здесь будут ваши приложения и проекты, в которых вы редактор."
                    else -> "В этом разделе пока нет приложений."
                }, Modifier.padding(vertical = 24.dp))
            }
            items(rows, key = { it.path }) { item ->
                val saved = item.path in favorites
                Surface(shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
                    Row(Modifier.fillMaxWidth().clickable {
                        if (sync.api === api) when (item.path) {
                            "music" -> openMainDestination(context, "Музыка")
                            "clips" -> openMainDestination(context, "Клипы")
                            "im" -> openMainDestination(context, "Чаты")
                            else -> openSection(context, item.path)
                        }
                    }.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Surface(shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.primaryContainer) {
                            val icon = when (item.kind) {
                                "game" -> Icons.Outlined.SportsEsports
                                "plugin" -> Icons.Outlined.Extension
                                "miniapp" -> Icons.Outlined.Apps
                                else -> Icons.Outlined.Widgets
                            }
                            Icon(icon, null, Modifier.padding(12.dp))
                        }
                        Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                            Text(item.name, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(item.category + if (!item.published) " · Черновик" else "", style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary)
                            if (item.description.isNotBlank()) Text(item.description, maxLines = 2,
                                style = MaterialTheme.typography.bodySmall, overflow = TextOverflow.Ellipsis)
                        }
                        IconToggleButton(saved, {
                            if (owner > 0 && sync.api === api) {
                                favorites = if (it) favorites + item.path else favorites - item.path
                                prefs.edit().putStringSet(serviceFavoriteKey(owner), favorites).apply()
                            }
                        }, enabled = owner > 0) {
                            Icon(if (saved) Icons.Filled.Star else Icons.Outlined.StarBorder,
                                (if (saved) "Убрать из избранного · " else "В избранное · ") + item.name)
                        }
                    }
                }
            }
        }
    }
}

// First-party destinations match web/ts/app/servicecatalog.ts. Offline games are bundled.
internal val socialServices = listOf(
    ServiceEntry("workflows", "Сценарии и согласования", "Инструменты", "Визуальный конструктор этапов и решения участников сообщества"),
    ServiceEntry("booking", "Запись и расписание", "Инструменты", "Свободные интервалы, онлайн-запись и управление встречами"),
    ServiceEntry("forms", "Заявки", "Инструменты", "Заявка в SocialNet, задача в Messenger и материалы в CloudBox"),
    ServiceEntry("assistant", "ИИ-ассистент", "Инструменты", "Идеи публикаций, вопросы для анкет и помощь с текстом"),
    ServiceEntry("dating", "Знакомства", "Общение", "Анкеты, общие интересы и взаимные симпатии"),
    ServiceEntry("digital", "Цифровые товары", "Инструменты", "Материалы авторов и подписки на 30 дней"),
    ServiceEntry("market", "Маркет", "Инструменты", "Товары, покупки за монеты и ваши заказы"),
    ServiceEntry("ads", "Реклама", "Инструменты", "Кампании, аудитория и отчёты"),
    ServiceEntry("spoken", "Подкасты и книги", "Медиа", "Серии, эпизоды и подписки на истории"),
    ServiceEntry("learn", "Mango Learn", "Инструменты", "Английский по песням и видео, AI Engineer, поиск RAG и личный словарь"),
    ServiceEntry("games", "Игровая платформа", "Медиа", "Игры, достижения и таблицы рекордов"),
    ServiceEntry("loyalty", "Бонусы", "Инструменты", "Вознаграждения за покупки и привилегии"),
    ServiceEntry("clips", "Клипы", "Медиа", "Короткие видео: листайте, смотрите и делитесь"),
    ServiceEntry("studio", "Кабинет автора", "Инструменты", "Публикации, календарь, медиатека и статистика"),
    ServiceEntry("live", "Эфиры", "Медиа", "Прямые трансляции, записи и чат"),
    ServiceEntry("ideas", "Идеи", "Медиа", "Фото и видео по темам, подборка дня и личная коллекция"),
    ServiceEntry("collections", "Коллекции", "Инструменты", "Подборки записей, фото, видео и ссылок"),
    ServiceEntry("music", "Музыка", "Медиа", "Ваша библиотека, плейлисты и перенос музыки"),
    ServiceEntry("videos", "Видео", "Медиа", "Смотрите и публикуйте видео"),
    ServiceEntry("photos", "Фотографии", "Медиа", "Снимки и альбомы"),
    ServiceEntry("im", "Мессенджер", "Общение", "Личные сообщения и беседы"),
    ServiceEntry("calls", "Звонки", "Общение", "Аудио- и видеозвонки"),
    ServiceEntry("communities", "Сообщества", "Общение", "Люди с общими интересами"),
    ServiceEntry("hikes", "Походы", "Активный отдых", "Найдите маршрут и компанию на выходные"),
    ServiceEntry("record", "Запись трека", "Активный отдых", "Сохраняйте пройденные маршруты"),
    ServiceEntry("companions", "Попутчики", "Активный отдых", "Планируйте путешествия вместе"),
    ServiceEntry("documents", "Файлы", "Инструменты", "Документы, GIF и архивы"),
    ServiceEntry("offline", "Офлайн", "Инструменты", "Сохранённые маршруты без сети"),
    ServiceEntry("support", "Поддержка", "Инструменты", "Задайте вопрос и получите ответ"),
    ServiceEntry("static/games/fleet/index.html", "Ледовый рейд", "Стратегии", "Морской бой и дуэли", "game"),
    ServiceEntry("static/games/index.html", "Офлайн-игры", "Головоломки", "Тетрис, Змейка, 2048, Сапёр и Судоку", "game")
)
