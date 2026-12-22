package com.socialnet.mobile

import android.animation.ValueAnimator
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.PowerManager
import androidx.compose.animation.core.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MusicNote
import androidx.compose.material3.Icon
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

internal enum class ArtworkVariant { THUMB, LARGE, ORIGINAL }

internal fun artworkUrls(variant:ArtworkVariant,legacy:String,thumb:String,large:String,original:String):List<String> =
 (when(variant){
  ArtworkVariant.THUMB->listOf(thumb,large,original,legacy)
  ArtworkVariant.LARGE->listOf(large,original,legacy,thumb)
  ArtworkVariant.ORIGINAL->listOf(original,large,legacy,thumb)
 }).map { it.trim() }.filter { it.isNotEmpty() && it != "null" }.distinct()

internal fun selectMusicArtwork(variant:ArtworkVariant,legacy:String,thumb:String,large:String,original:String):String =
    artworkUrls(variant,legacy,thumb,large,original).firstOrNull().orEmpty()

internal suspend fun <T : Any> firstAvailableArt(urls: List<String>, fetch: suspend (String) -> T?): T? {
    for (url in urls) {
        try { fetch(url)?.let { return it } }
        catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* a failed rendition does not invalidate other sizes */ }
    }
    return null
}

internal fun musicArtworkUrls(track: JSONObject?, variant: ArtworkVariant) =
    artworkUrls(variant, track?.optString("cover_url").orEmpty(), track?.optString("cover_thumb_url").orEmpty(),
        track?.optString("cover_large_url").orEmpty(), track?.optString("cover_original_url").orEmpty())

internal fun musicCoverURL(track: JSONObject?,variant: ArtworkVariant): String =
    musicArtworkUrls(track,variant).firstOrNull().orEmpty()

private val trackUUID = Regex("[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}")

// The unversioned route serves the current artwork even for an old queue entry.
// Only the active player should request it when metadata contains no artwork.
internal fun playerArtCandidates(id:String, variant:ArtworkVariant, linked:List<String>):List<String> {
    if (!trackUUID.matches(id)) return linked
    val base = "/audio-covers/$id.jpg?size="
    val fallback = if (variant == ArtworkVariant.THUMB) listOf("thumb","large")
                   else if (variant == ArtworkVariant.ORIGINAL) listOf("original","large","thumb")
                   else listOf("large","thumb")
    return (linked + fallback.map { base + it }).distinct()
}

internal fun temporaryArtFailure(e:Exception) = e is java.io.IOException ||
    (e is ApiFailure && (e.status in 500..599 || e.status in listOf(408,429)))

internal suspend fun <T : Any> playerArt(
    urls:List<String>, fetch:suspend (String)->T?
):T? {
    var transient:Exception? = null
    val image = firstAvailableArt(urls) { url ->
        try { fetch(url) }
        catch (e:CancellationException) { throw e }
        catch (e:Exception) {
            if (temporaryArtFailure(e)) transient=e
            null
        }
    }
    if (image == null) transient?.let { throw it }
    return image
}

// Keep enough pixels for the actual display; bound allocations for huge originals.
internal fun artworkSampleSize(width:Int,height:Int,target:Int):Int {
 var sample=1
 val side=maxOf(width,height)
 val wanted=target.coerceIn(64,2048)
 while(side/(sample*2)>=wanted)sample*=2
 return sample
}

private fun coverShade(bitmap: Bitmap): Color {
    var r = 0L
    var g = 0L
    var b = 0L
    var count = 0
    for (y in 0 until bitmap.height step maxOf(1, bitmap.height / 24)) {
        for (x in 0 until bitmap.width step maxOf(1, bitmap.width / 24)) {
            val pixel = bitmap.getPixel(x, y)
            val red = android.graphics.Color.red(pixel)
            val green = android.graphics.Color.green(pixel)
            val blue = android.graphics.Color.blue(pixel)
            val weight = 1 + (maxOf(red, green, blue) - minOf(red, green, blue)) / 24
            r += red * weight
            g += green * weight
            b += blue * weight
            count += weight
        }
    }
    return Color(android.graphics.Color.rgb((r / count * .65).toInt(), (g / count * .65).toInt(), (b / count * .65).toInt()))
}

internal fun musicCoverScale(phase: Float, beat: Float): Float =
    1f + phase.coerceIn(0f, 1f) * .032f + beat.coerceIn(0f, 1f) * .012f

// The service delivers static JPEG variants. Animate the original artwork locally,
// using the existing audio analysis when enabled, without requesting permissions.
@Composable
private fun liveArtwork(shade: Color): Modifier {
    val context = LocalContext.current
    val state by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    if (!state.isAtLeast(Lifecycle.State.RESUMED) || !ValueAnimator.areAnimatorsEnabled() ||
        context.getSystemService(PowerManager::class.java).isPowerSaveMode) return Modifier
    val music = remember(context) { MusicSession.get(context) }
    val movement = rememberInfiniteTransition(label = "cover")
    val phase by movement.animateFloat(
        initialValue = 0f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(4_800, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "light"
    )
    return Modifier.graphicsLayer {
        val scale = musicCoverScale(phase, if (music.analysisEnabled) music.spectrum.beat else 0f)
        scaleX = scale
        scaleY = scale
    }.drawWithContent {
        drawContent()
        val light = Offset(size.width * (phase * 1.5f - .25f), size.height * (.25f + .5f * phase))
        drawRect(Brush.radialGradient(
            listOf(Color.White.copy(alpha = .18f), shade.copy(alpha = .11f), Color.Transparent),
            center = light, radius = size.maxDimension * .64f
        ))
    }
}

@Composable
internal fun Cover(
    api: SocialnetApi, t: JSONObject?, modifier: Modifier, fit: Boolean = false,
    original: Boolean = false, emitColor: Boolean = true, animate: Boolean = false,
    activeTrack: Boolean = false, preview: Bitmap? = null, onLoaded: (Bitmap) -> Unit = {},
    onColor: (Color) -> Unit = {}
) {
    val variant = when {
        original -> ArtworkVariant.ORIGINAL
        fit -> ArtworkVariant.LARGE
        else -> ArtworkVariant.THUMB
    }
    val id = t?.optString("id").orEmpty()
    val linked = musicArtworkUrls(t,variant)
    val active = activeTrack || original || (fit && emitColor)
    val candidates = remember(id,variant,linked,active) {
        if (active) playerArtCandidates(id,variant,linked) else linked
    }
    var targetPixels by remember { mutableIntStateOf(0) }
    var bitmap by remember(api,id,candidates) { mutableStateOf<Bitmap?>(null) }
    var shade by remember(api,id,candidates) { mutableStateOf(Color(0xFF354B43)) }
    var attempt by remember(id) { mutableIntStateOf(0) }
    var status by remember(id,candidates) { mutableStateOf("") }
    val notifyColor by rememberUpdatedState(onColor)
    val notifyImage by rememberUpdatedState(onLoaded)
    LaunchedEffect(shade, emitColor) { if (emitColor) notifyColor(shade) }
    LaunchedEffect(bitmap,emitColor) { if (emitColor) bitmap?.let { notifyImage(it) } }
    LaunchedEffect(api,id,candidates,targetPixels,attempt) {
        if (targetPixels == 0) return@LaunchedEffect
        status = ""
        val target = targetPixels
        suspend fun decode(url: String): Pair<Bitmap,Color>? {
            val bytes = api.download(api.mediaPath(url))
            return withContext(Dispatchers.Default) {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                val options = BitmapFactory.Options().apply {
                    inSampleSize = artworkSampleSize(bounds.outWidth, bounds.outHeight, target)
                }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.let { it to coverShade(it) }
            }
        }
        var result: Pair<Bitmap,Color>? = null
        var failed = false
        // The offline cache backs off for five seconds after an interrupted download.
        for (retry in 0..1) {
            try {
                result = playerArt(candidates, ::decode)
                failed = false
                break
            } catch (e: CancellationException) { throw e }
            catch (e: Exception) {
                failed = true
                if (!active || retry != 0 || !temporaryArtFailure(e) || (e is ApiFailure && e.status==429)) break
                kotlinx.coroutines.delay(5_500)
            }
        }
        if (active && id.isNotBlank() && !failed &&
            (result == null || (original && t?.optString("cover_original_url").isNullOrBlank()))) {
            result?.let { bitmap=it.first; shade=it.second }
            try {
                val fresh = musicArtworkUrls(api.request("/tracks/"+android.net.Uri.encode(id), allowOffline=false), variant)
                if (fresh.isEmpty() && result == null) status = "У трека нет обложки"
                result = firstAvailableArt(fresh - candidates.toSet(), ::decode) ?: result
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { /* keep the local preview */ }
        }
        if (result != null) { bitmap = result.first; shade = result.second }
        else if (status.isEmpty()) status = "Обложку не удалось загрузить"
    }
    Box(modifier.onSizeChanged { targetPixels = maxOf(it.width, it.height).coerceIn(64, 2048) }
        .clip(RoundedCornerShape(if (fit) 24.dp else 12.dp))
        .then(if (animate && fit && !original) liveArtwork(shade) else Modifier)
        .then(if (original) Modifier else Modifier.background(Brush.linearGradient(
            listOf(lerp(shade, Color.White, .16f), lerp(shade, Color.Black, .5f))))),
        contentAlignment = Alignment.Center) {
        val image = bitmap ?: preview
        if (image == null && (original || (fit && emitColor))) {
            if (status.isEmpty()) CircularProgressIndicator(color = Color.White)
            else Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(status, color = Color.White)
                Button(onClick = { attempt++ }) { Text("Повторить") }
            }
        } else if (image == null) Icon(Icons.Default.MusicNote, null, Modifier.size(48.dp), tint = Color.White)
        else Image(image.asImageBitmap(),
            if (fit) stringResource(R.string.music_cover_description, t?.optString("title").orEmpty()) else null,
            Modifier.fillMaxSize(),
            contentScale = if (original) ContentScale.Fit else ContentScale.Crop)
    }
}
