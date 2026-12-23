package com.socialnet.mobile

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.*
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Velocity
import androidx.compose.ui.unit.dp

@Composable
internal fun Modifier.playerTabsSwipe(lyrics: Boolean, select: (Boolean) -> Unit): Modifier {
    val choose by rememberUpdatedState(select)
    return pointerInput(lyrics) {
        var travel = 0f
        detectHorizontalDragGestures(
            onDragStart = { travel = 0f },
            onDragEnd = {
                val threshold = minOf(32.dp.toPx(), size.width * .12f)
                if (travel < -threshold && !lyrics) choose(true)
                if (travel > threshold && lyrics) choose(false)
            },
            onDragCancel = { travel = 0f }
        ) { _, delta -> travel += delta }
    }
}

// The list gets the first chance to scroll. Only a pull starting at the top can dismiss.
@Composable
internal fun Modifier.playerPullDown(dismiss: () -> Unit): Modifier {
    val close by rememberUpdatedState(dismiss)
    val density = LocalDensity.current
    val pull = remember(density) {
        object : NestedScrollConnection {
            var distance = 0f
            var scrolled = false
            fun reset() { distance = 0f; scrolled = false }
            override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
                if (source != NestedScrollSource.UserInput) return Offset.Zero
                if (consumed.y != 0f || available.y < 0) scrolled = true
                if (scrolled || available.y <= 0) return Offset.Zero
                distance += available.y
                return Offset(0f, available.y)
            }
            override suspend fun onPreFling(available: Velocity): Velocity {
                val shouldClose = !scrolled && with(density) {
                    distance >= 52.dp.toPx() || (distance >= 16.dp.toPx() && available.y >= 650.dp.toPx())
                }
                reset()
                if (!shouldClose) return Velocity.Zero
                close()
                return Velocity(0f, available.y)
            }
        }
    }
    return pointerInput(pull) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false)
            pull.reset()
        }
    }.nestedScroll(pull)
}
