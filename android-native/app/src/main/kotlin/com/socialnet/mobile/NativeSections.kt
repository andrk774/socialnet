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

private val uid = "[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}"
private val routePath = Regex("(?:trails/$uid|routes/$uid(?:/print|/team)?)")
private val articlePath = Regex("articles/([1-9][0-9]{0,18})(?:/edit)?")
private val management = setOf("admin", "admin/users", "admin/errors", "ads")
private val addition = setOf("edit", "support", "reports/mine", "collections", "articles/new", "search/geo",
    "trails", "routes", "offline/routes", "coins", "digital","loyalty",
    "forms","booking","workflows","hikes/new","market","spoken","games","dating","studio","studio/insights","statistics","profile-preview","help/comments")
private fun positiveId(raw:String) = raw.matches(Regex("[1-9][0-9]{0,18}")) && raw.toLongOrNull()!=null

internal fun canManageSocial(me:org.json.JSONObject):Boolean =
    (me.optJSONArray("permissions")?.length() ?: 0) > 0

private fun handledQuery(path:String, query:String):Boolean {
    val parts = query.split('&')
    val args = parts.associate { it.substringBefore('=') to it.substringAfter('=', "") }
    if(parts.size!=args.size || args.values.any { it.isBlank() }) return false
    return when(path) {
        "market" -> query=="tab=exchange" || (args.keys==setOf("product") && positiveId(args.getValue("product")))
        "forms" -> query.matches(Regex("submission=$uid|article=SN-[0-9]{3}")) ||
            (args.size==1 && args.keys.first() in setOf("community","ad") && positiveId(args.values.first()))
        "workflows" -> args.keys==setOf("community") && positiveId(args.getValue("community"))
        "services" -> query=="tab=game"
        "scheduled" -> args.keys==setOf("community") && positiveId(args.getValue("community"))
        "digital" -> query=="library=1" || (args.keys==setOf("author") && positiveId(args.getValue("author")))
        "loyalty" -> query=="tab=promo"
        "support" -> args.keys==setOf("ticket") && positiveId(args.getValue("ticket"))
        "wallet" -> query.matches(Regex("payment=[a-zA-Z0-9_-]{1,100}"))
        "search/geo" -> args.keys==setOf("lat","lon") &&
            args["lat"]?.toDoubleOrNull()?.let { it in -90.0..90.0 }==true &&
            args["lon"]?.toDoubleOrNull()?.let { it in -180.0..180.0 }==true
        "admin" -> args.all { (key,v) -> when(key) {
            "tab" -> v.matches(Regex("[a-zA-Z0-9_-]{1,56}"))
            "user" -> positiveId(v)
            "ticket" -> args["tab"]=="tickets" && positiveId(v)
            else -> false
        } }
        "edit" -> args.keys==setOf("section") && args["section"] in profileFields.keys
        else -> path.startsWith("events/") && positiveId(path.substringAfter('/')) && query=="from=qr"
    }
}

// Unrecognised filters and anchors stay intact in the built-in web client.
internal fun nativeSection(server: String, url: String): String? = runCatching {
    val base = URI(server)
    val uri = URI(url)
    if (uri.scheme != base.scheme || uri.host != base.host || uri.port != base.port ||
        uri.userInfo != null || uri.rawFragment != null) return null
    val section = uri.rawPath.removePrefix("/").removeSuffix("/")
    uri.rawQuery?.let { query -> return if(handledQuery(section, query)) "$section?$query" else null }
    section.takeIf { isDetail(it) || it in travelSections || it in collectionSections || it in readingSections ||
        (it.startsWith("events/") && positiveId(it.substringAfter('/').removeSuffix("/print"))) ||
        it in management || it in addition || routePath.matches(it) || isArcadePath(it) ||
        articlePath.matchEntire(it)?.groupValues?.get(1)?.toLongOrNull()!=null ||
        ((it.startsWith("collections/") || it.startsWith("fundraisers/")) && positiveId(it.substringAfter('/'))) ||
        it in setOf("services", "nearby", "photos") }
}.getOrNull()

internal fun openSiteSection(context: Context, section: String) {
    require(nativeSection(BuildConfig.SERVER_URL,BuildConfig.SERVER_URL.trimEnd('/')+"/"+section)!=null)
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


// Intents from outside the app may navigate to content, never initiate a mutation,
// approve a login or pass an uncontrolled destination to SectionActivity.
internal fun socialLink(server:String, input:String?):String? {
    if(input==null || input.length>2048) return null
    profileUsername(server,input)?.let { return "u/$it" }
    val path=nativeSection(server,input) ?: return null
    return path.takeIf { it.substringBefore('/').substringBefore('?') in
        setOf("p","c","collections","articles","events","trails","routes","search","market","digital","support",
            "fundraisers","scheduled","hikes","booking","forms","workflows","games","spoken","wallet","loyalty") }
}
