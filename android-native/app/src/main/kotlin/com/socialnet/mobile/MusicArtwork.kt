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

internal fun selectMusicArtwork(variant:ArtworkVariant,legacy:String,thumb:String,large:String,original:String):String =
 (when(variant){
  ArtworkVariant.THUMB->listOf(thumb,large,original,legacy)
  ArtworkVariant.LARGE->listOf(large,original,legacy,thumb)
  ArtworkVariant.ORIGINAL->listOf(original,large,legacy,thumb)
 }).firstOrNull{it.isNotBlank()&&it!="null"}.orEmpty()

internal fun musicCoverURL(track:JSONObject?,variant:ArtworkVariant):String = selectMusicArtwork(
 variant,track?.optString("cover_url").orEmpty(),track?.optString("cover_thumb_url").orEmpty(),
 track?.optString("cover_large_url").orEmpty(),track?.optString("cover_original_url").orEmpty())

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
        animationSpec = infiniteRepeatable(tween(8_000, easing = FastOutSlowInEasing), RepeatMode.Reverse),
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
            listOf(Color.White.copy(alpha = .11f), shade.copy(alpha = .08f), Color.Transparent),
            center = light, radius = size.maxDimension * .64f
        ))
    }
}

@Composable
internal fun Cover(
    api: SocialnetApi, t: JSONObject?, modifier: Modifier, fit: Boolean = false,
    original: Boolean = false, emitColor: Boolean = true, animate: Boolean = false,
    onColor: (Color) -> Unit = {}
) {
    var refreshed by remember(t) { mutableStateOf(t) }
    // Old restored queues can lack large variants. Keep cached art offline.
    LaunchedEffect(t, fit) {
        val id = t?.optString("id").orEmpty()
        if (fit && id.isNotBlank()) try {
            refreshed = api.request("/tracks/$id")
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* retain local metadata */ }
    }
    val variant = when {
        original -> ArtworkVariant.ORIGINAL
        fit -> ArtworkVariant.LARGE
        else -> ArtworkVariant.THUMB
    }
    val url = musicCoverURL(refreshed, variant)
    var targetPixels by remember { mutableIntStateOf(0) }
    var bitmap by remember(url) { mutableStateOf<Bitmap?>(null) }
    var shade by remember(url) { mutableStateOf(Color(0xFF354B43)) }
    val notifyColor by rememberUpdatedState(onColor)
    LaunchedEffect(shade, emitColor) { if (emitColor) notifyColor(shade) }
    LaunchedEffect(url, targetPixels) {
        if (url.isBlank() || targetPixels == 0) return@LaunchedEffect
        try {
            val bytes = api.download(api.mediaPath(url))
            val target = targetPixels
            val result = withContext(Dispatchers.Default) {
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                val options = BitmapFactory.Options().apply {
                    inSampleSize = artworkSampleSize(bounds.outWidth, bounds.outHeight, target)
                }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.let { it to coverShade(it) }
            }
            if (result != null) { bitmap = result.first; shade = result.second }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* keep placeholder */ }
    }
    Box(modifier.onSizeChanged { targetPixels = maxOf(it.width, it.height).coerceIn(64, 2048) }
        .clip(RoundedCornerShape(if (fit) 24.dp else 12.dp))
        .background(Brush.linearGradient(listOf(Color(0xFF345B64), Color(0xFF19172C)))),
        contentAlignment = Alignment.Center) {
        val image = bitmap
        if (image == null) Icon(Icons.Default.MusicNote, null, Modifier.size(48.dp), tint = Color.White)
        else Image(image.asImageBitmap(),
            if (fit) stringResource(R.string.music_cover_description, t?.optString("title").orEmpty()) else null,
            Modifier.fillMaxSize().then(if (animate && fit && !original) liveArtwork(shade) else Modifier),
            contentScale = if (fit) ContentScale.Fit else ContentScale.Crop)
    }
}
