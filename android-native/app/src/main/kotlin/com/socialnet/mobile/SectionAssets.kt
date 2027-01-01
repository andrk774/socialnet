package com.socialnet.mobile

import android.content.res.AssetManager
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.FileNotFoundException

// Only paths handled by the SPA can receive the local entry point. Authentication,
// OAuth consent, payment returns, server-owned documents and media stay on HTTPS.
internal val clientPages = setOf(
    "friends","ads","dating","market","spoken","learn","games","loyalty","nearby","support","services",
    "forms","booking","workflows","studio","live","ideas","collections","profile-preview","reports","help",
    "legal-info","authors","about","business","safety","u","p","clips","tag","im","assistant","notifications",
    "communities","photos","hikes","companions","events","routes","offline","record","articles","rides",
    "feeds","plus","digital","fundraisers","c","music","videos","coins","statistics","calls","developers",
    "mini-apps","edit","settings","search","bookmarks","documents","scheduled","admin","data_protection"
)
internal fun bundledEntry(path:String):String? {
    if (!path.startsWith('/') || path.startsWith("//") || path.contains('\\') ||
        path.split('/').any { it=="." || it==".." }) return null
    val section=path.drop(1)
    return when {
        section!=arcadeRoot && isArcadePath(section) -> section.removePrefix("static/")
        section.isEmpty() || section.substringBefore('/') in clientPages -> "index.html"
        else -> null
    }
}

private val assetName=Regex("[a-zA-Z0-9_-][a-zA-Z0-9._-]*")
internal fun sectionResource(path:String):String? {
    if(path=="/static/translation-worker.js" || !path.startsWith("/static/")) return null
    val file=path.removePrefix("/static/")
    if(file.split('/').any { !assetName.matches(it) }) return null
    if('/' in file && file.substringBefore('/') !in setOf("games","vendor","app")) return null
    return file.takeIf { it.substringAfterLast('.') in setOf("js","css","mjs","svg","png","woff2") }
}

internal class SectionAssets(private val assets:AssetManager,initial:Uri) {
    private val start=initial.encodedPath.orEmpty()
    private val entry=bundledEntry(start)
    val game=entry?.startsWith("games/")==true

    // Called exclusively for same-origin GET after checking scheme, host, port and userinfo.
    fun load(request:WebResourceRequest):WebResourceResponse? {
        if(entry==null) return null
        val path=request.url.encodedPath ?: return null
        val file=if(request.isForMainFrame) entry.takeIf { path==start } ?: return null
                 else sectionResource(path) ?: return null
        val mime=when(file.substringAfterLast('.')) {
            "html" -> "text/html"
            "js","mjs" -> "text/javascript"
            "css" -> "text/css"
            "svg" -> "image/svg+xml"
            "png" -> "image/png"
            "woff2" -> "font/woff2"
            else -> return null
        }
        val data=try { assets.open("client/$file") } catch(_:FileNotFoundException){ return null }
        val headers=mapOf("X-Content-Type-Options" to "nosniff","Cache-Control" to "no-store",
            "Permissions-Policy" to "camera=(self), microphone=(self), geolocation=(self), payment=()",
            "Content-Security-Policy" to ("default-src 'self'; script-src 'self'; style-src 'self'; "+
                "img-src 'self' blob: data: https://tile0.maps.2gis.com https://tiles.api-maps.yandex.ru; "+
                "media-src 'self' blob:; connect-src 'self'; frame-src 'self' https:; object-src 'none'; "+
                "base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests"))
        return WebResourceResponse(mime,if(mime.startsWith("text"))"UTF-8" else null,200,"OK",headers,data)
    }
}
