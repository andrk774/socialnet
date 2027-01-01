package com.socialnet.mobile

import android.graphics.Color
import android.text.SpannableString
import android.text.Spanned
import android.text.style.BackgroundColorSpan
import android.text.style.ForegroundColorSpan
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.media3.common.Effect
import androidx.media3.effect.*
import androidx.media3.transformer.Effects

internal enum class ClipFrame(val label: String, val ratio: Float?) {
    Source("Исходный", null), Portrait("9:16", 9f/16), Square("1:1", 1f), Wide("16:9", 16f/9)
}

internal enum class ClipFilter(val label: String) {
    None("Без фильтра"), Mono("Ч/б"), Vivid("Контраст"), Light("Светлее"), Negative("Негатив")
}

internal data class VideoEdit(
    val frame: ClipFrame = ClipFrame.Source,
    val filter: ClipFilter = ClipFilter.None,
    val rotation: Int = 0,
    val mirror: Boolean = false,
    val caption: String = ""
) {
    fun rotate() = copy(rotation = (rotation + 90) % 360)
    fun withCaption(value: String) = copy(caption = value.lines().take(2).joinToString("\n") { it.take(22) })
}

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun VideoEdit.effects(): Effects {
    val video = mutableListOf<Effect>()
    if (rotation != 0 || mirror) {
        video += ScaleAndRotateTransformation.Builder()
            .setRotationDegrees(rotation.toFloat())
            .setScale(if (mirror) -1f else 1f, 1f).build()
    }
    frame.ratio?.let { video += Presentation.createForAspectRatio(it, Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP) }
    when (filter) {
        ClipFilter.None -> Unit
        ClipFilter.Mono -> video += RgbFilter.createGrayscaleFilter()
        ClipFilter.Vivid -> video += Contrast(.20f)
        ClipFilter.Light -> video += Brightness(.12f)
        ClipFilter.Negative -> video += RgbFilter.createInvertedFilter()
    }
    if (caption.isNotBlank()) {
        val text = SpannableString(caption.trim()).apply {
            setSpan(ForegroundColorSpan(Color.WHITE), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            setSpan(BackgroundColorSpan(0xAA101421.toInt()), 0, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        }
        val settings = StaticOverlaySettings.Builder().setBackgroundFrameAnchor(0f, -.58f).build()
        video += OverlayEffect(listOf(TextOverlay.createStaticTextOverlay(text, settings)))
    }
    return Effects(emptyList(), video)
}

@Composable
internal fun EditChoices(edit: VideoEdit, onChange: (VideoEdit) -> Unit) {
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        ClipFrame.entries.forEach { frame ->
            FilterChip(edit.frame == frame, { onChange(edit.copy(frame = frame)) }, { Text(frame.label) })
        }
    }
    if (edit.frame != ClipFrame.Source) Text("Края будут обрезаны по центру", style = MaterialTheme.typography.bodySmall)
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        ClipFilter.entries.forEach { filter ->
            FilterChip(edit.filter == filter, { onChange(edit.copy(filter = filter)) }, { Text(filter.label) })
        }
    }
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        FilterChip(edit.rotation != 0, { onChange(edit.rotate()) }, { Text("Поворот · " + edit.rotation + "°") })
        FilterChip(edit.mirror, { onChange(edit.copy(mirror = !edit.mirror)) }, { Text("Зеркало") })
    }
    SocialTextField(edit.caption, { onChange(edit.withCaption(it)) }, label = { Text("Надпись на видео") }, maxLines = 2)
    Text("До двух строк по 22 знака. Результат появится после обработки.", style = MaterialTheme.typography.bodySmall)
}
