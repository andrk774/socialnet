package com.socialnet.mobile

import android.animation.ValueAnimator
import android.os.PowerManager
import androidx.compose.animation.core.*
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.socialnet.mobile.theme.ThemeChoice
import com.socialnet.mobile.theme.appearancePreference
import kotlin.math.*

private const val HEADER_KEY = "top_bar_lights"
private val bulbs = listOf(
    Color(0xffff315f), Color(0xff009bff), Color(0xffffad00), Color(0xff00c888),
    Color(0xffd645fc), Color(0xffff6840), Color(0xff3466ff), Color(0xffffb500)
)

@Composable internal fun HeaderLightsSettings() {
    val choice = appearancePreference(HEADER_KEY, "plain")
    Text("Верхняя панель", style = MaterialTheme.typography.titleLarge)
    Column(Modifier.selectableGroup()) {
        ThemeChoice(HEADER_KEY, "plain", "Без украшений", choice == "plain")
        ThemeChoice(HEADER_KEY, "lights", "Новый год", choice == "lights")
        ThemeChoice(HEADER_KEY, "still", "Новый год без анимации", choice == "still")
    }
    if (choice != "plain") HeaderLights(Modifier.fillMaxWidth().height(24.dp))
}

@Composable internal fun HeaderLights(modifier: Modifier) {
    val choice = appearancePreference(HEADER_KEY, "plain")
    if (choice !in listOf("lights", "still")) return
    val context = LocalContext.current
    val state by LocalLifecycleOwner.current.lifecycle.currentStateFlow.collectAsState()
    val moving = choice == "lights" && state.isAtLeast(Lifecycle.State.RESUMED) &&
        ValueAnimator.areAnimatorsEnabled() && !context.getSystemService(PowerManager::class.java).isPowerSaveMode
    val phase = if (moving) {
        rememberInfiniteTransition(label = "Гирлянда").animateFloat(
            0f, 2f * PI.toFloat(), infiniteRepeatable(tween(4600, easing = LinearEasing)), label = "Сияние"
        )
    } else null
    val wire = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = .58f)
    Canvas(modifier) {
        val time = phase?.value ?: 0f
        val spacing = 34.dp.toPx()
        val drop = 3.dp.toPx()
        val span = spacing * 4
        val count = ceil(size.width / spacing).toInt()
        val cord = Path().apply {
            moveTo(0f, 0f)
            for (n in 0..count / 4) {
                quadraticTo(span * (n + .5f), 2 * drop, span * (n + 1), 0f)
            }
        }
        drawPath(cord, wire, style = androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
        for (n in 0 until count) {
            val t = (n % 4 + .5f) / 4f
            val x = spacing * (n + .5f)
            val y = 4f * t * (1f - t) * drop
            val lamp = Offset(x + 1.dp.toPx() * sin(time + n), y + 4.dp.toPx())
            val color = bulbs[n % bulbs.size]
            val glow = .8f + .2f * cos(time - n * .82f)
            drawCircle(Brush.radialGradient(listOf(color.copy(alpha = .65f * glow), Color.Transparent),
                lamp, radius = 14.dp.toPx()), 14.dp.toPx(), lamp)
            drawLine(wire, Offset(x, y), lamp, 3.dp.toPx())
            drawOval(color.copy(alpha = .65f + .35f * glow), lamp - Offset(3.dp.toPx(), 3.5.dp.toPx()),
                Size(6.dp.toPx(), 7.dp.toPx()))
            drawCircle(Color.White, .85.dp.toPx(), lamp - Offset(1.dp.toPx(), 1.dp.toPx()))
            val glint = Offset(x + spacing * .48f, y + 5.dp.toPx())
            val ray = 2.dp.toPx() * glow
            drawLine(color, glint - Offset(0f, ray), glint + Offset(0f, ray), 1.dp.toPx())
            drawLine(color, glint - Offset(ray, 0f), glint + Offset(ray, 0f), 1.dp.toPx())
        }
    }
}
