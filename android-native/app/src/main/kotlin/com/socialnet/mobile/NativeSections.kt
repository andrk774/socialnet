package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import java.net.URI

internal val travelSections = mapOf("hikes" to "Походы", "companions" to "Попутчики", "rides" to "Подвоз",
    "record" to "Записать трек", "offline" to "Офлайн", "plus" to "Плюс", "wallet" to "Кошелёк")
private val postPath=Regex("p/[1-9][0-9]{0,18}")
private val communityPath=Regex("c/[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,79}")
private fun isDetail(path:String) = communityPath.matches(path) ||
    (postPath.matches(path) && path.substringAfter('/').toLongOrNull()!=null)

internal val collectionSections = setOf("feeds", "documents", "bookmarks", "scheduled")
internal val readingSections = setOf("articles", "fundraisers", "workshops")

// Do not drop a filter, an anchor or a deep link on the way to a native screen.
internal fun nativeSection(server: String, url: String): String? = runCatching {
    val base = URI(server)
    val uri = URI(url)
    if (uri.scheme != base.scheme || uri.host != base.host || uri.port != base.port ||
        uri.userInfo != null || uri.rawFragment != null) return null
    if (uri.rawPath == "/services" && uri.rawQuery == "tab=game") return "services?tab=game"
    if (uri.rawQuery != null) return null
    val section = uri.rawPath.removePrefix("/").removeSuffix("/")
    section.takeIf { isDetail(it) || it in travelSections || it in collectionSections || it in readingSections ||
        it in setOf("services", "nearby", "photos") }
}.getOrNull()

internal fun openSiteSection(context: Context, section: String) {
    require(isDetail(section) || section in travelSections || section in collectionSections || section in readingSections || section in setOf("services", "nearby"))
    val url = BuildConfig.SERVER_URL.trimEnd('/') + "/" + section
    context.startActivity(Intent(context, SectionActivity::class.java).putExtra("url", url).putExtra("site", true))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SectionFrame(api: SocialnetApi, section: String, onBack: () -> Unit) {
    val context = LocalContext.current
    val title=when {
        section.startsWith("p/") -> "Запись"
        section.startsWith("c/") -> "Сообщество"
        else -> travelSections.getValue(section)
    }
    Scaffold(topBar = {
        TopAppBar(title = { Text(title) }, navigationIcon = {
            IconButton(onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Назад") }
        }, actions = {
            TextButton({ openSiteSection(context, section) }) { Text("На сайте") }
        })
    }) { insets ->
        Box(Modifier.padding(insets).consumeWindowInsets(insets).fillMaxSize().padding(horizontal = 16.dp)) {
            if(section.startsWith("p/")) NativeFeed(api, singlePost=section.substringAfter('/').toLong())
            else if(section.startsWith("c/")) CommunityScreen(api,section.substringAfter('/'),onBack)
            else when(section) {
                "record" -> RouteRecorder(api)
                "offline" -> OfflineShelf(api)
                "wallet", "plus" -> AccountBenefits(api, section)
                else -> TravelBoard(api, section)
            }
        }
    }
}
