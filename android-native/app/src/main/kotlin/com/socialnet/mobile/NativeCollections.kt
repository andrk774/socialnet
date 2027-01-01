package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.*
import org.json.JSONObject

/** A filter change creates a new result set, so a late page cannot overwrite another category. */
internal class CollectionPage(val api: SocialnetApi, val path: String, private val scope: CoroutineScope) {
    var rows by mutableStateOf(emptyList<JSONObject>())
    var total by mutableIntStateOf(0)
    var loading by mutableStateOf(true)
    var saving by mutableStateOf(false)
    var error by mutableStateOf("")
    var notice by mutableStateOf("")
    var next by mutableStateOf<String?>(null)
    private var request = 0
    val busy get() = loading || saving

    suspend fun fetch(more: Boolean = false) {
        val cursor = if (more) next ?: return else null
        val generation = ++request
        loading = true
        error = ""
        try {
            val page = api.request(collectionPagePath(path, cursor),allowOffline=false)
            if (request != generation) return
            val following = page.pageCursor()
            check(cursor == null || cursor != following)
            rows = ((if (more) rows else emptyList()) + page.objectItems()).distinctBy { it.getString("id") }
            total = page.optInt("total",rows.size)
            next = following
        } catch (e: CancellationException) { throw e }
        catch (e: Exception) { if (generation == request) error = mobileOperationError(e) }
        finally { if (generation == request) loading = false }
    }
    fun refresh() { if (!busy) scope.launch { fetch() } }
    fun more() { if (!busy) scope.launch { fetch(true) } }
    fun change(action: suspend () -> Unit) {
        if (busy) return
        saving=true
        notice=""
        error=""
        scope.launch {
            try { action() }
            catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                error = if (e is IllegalArgumentException && e.message?.startsWith("Выберите") == true)
                    e.message.orEmpty() else mobileOperationError(e)
            } finally { saving=false }
        }
    }
}

@Composable
internal fun collectionPage(api: SocialnetApi, path: String, refresh: Int): CollectionPage {
    val scope = rememberCoroutineScope()
    val page = remember(api,path) { CollectionPage(api,path,scope) }
    LaunchedEffect(page,refresh) { if (!page.saving) page.fetch() }
    return page
}

@Composable
internal fun CollectionProgress(page: CollectionPage) {
    if (page.busy) LinearProgressIndicator(Modifier.fillMaxWidth())
    if (page.error.isNotBlank()) Row(Modifier.padding(horizontal=14.dp),verticalAlignment=Alignment.CenterVertically) {
        Text(page.error,Modifier.weight(1f),color=MaterialTheme.colorScheme.error)
        TextButton(onClick=page::refresh,enabled=!page.busy) { Text("Обновить") }
    } else if (page.notice.isNotBlank()) Text(page.notice, Modifier.padding(12.dp),style=MaterialTheme.typography.bodyMedium)
}

internal fun LazyListScope.collectionFooter(page: CollectionPage, empty: String) {
    if (page.next != null) item {
        TextButton(onClick=page::more, enabled=!page.busy,modifier=Modifier.fillMaxWidth()) { Text("Показать ещё") }
    } else if (page.rows.isEmpty() && !page.loading && page.error.isEmpty()) item {
        Text(empty,Modifier.padding(20.dp),color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
internal fun CollectionConfirm(title: String, detail: String, label: String, close: ()->Unit, confirm: ()->Unit) {
    AlertDialog(onDismissRequest=close,title={Text(title)},text={Text(detail)},
        dismissButton={TextButton(onClick=close){Text("Назад")}},
        confirmButton={TextButton(onClick={close();confirm()}){Text(label,color=MaterialTheme.colorScheme.error)}})
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun NativeCollections(api: SocialnetApi, section: String, onBack: () -> Unit) {
    val title = collectionNames[section.substringBefore('?')] ?: return
    val context = LocalContext.current
    val session = remember(context) { MusicSession.get(context) }
    var full by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    BackHandler(onBack=onBack)
    if (full) MusicFull(api,session) { full=false }
    Scaffold(topBar={TopAppBar(title={Text(title,maxLines=1,overflow=TextOverflow.Ellipsis)},
        navigationIcon={IconButton(onClick=onBack){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад")}},
        actions={IconButton(onClick={refresh++}){Icon(Icons.Outlined.Refresh,"Обновить")}})},
        bottomBar={MusicMini(api,session){full=true}}) { padding ->
        key(api,section) {
            Column(Modifier.fillMaxSize().padding(padding)) {
                when (section.substringBefore('?')) {
                    "feeds" -> CustomFeeds(api,refresh)
                    "bookmarks" -> SavedBookmarks(api,refresh,session)
                    "documents" -> DocumentLibrary(api,refresh)
                    "scheduled" -> PublicationCalendar(api,refresh,section.substringAfter("?community=","").toLongOrNull())
                }
            }
        }
    }
}
