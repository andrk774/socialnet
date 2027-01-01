package com.socialnet.mobile

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp

// Animate only the incoming layer. Keeping an outgoing screen alive can run
// its media, location and network effects after the user leaves the section.
@Composable
internal fun Modifier.sectionEntrance(destination: Any): Modifier {
    val progress = remember { Animatable(1f) }
    val motion = com.socialnet.mobile.theme.LocalMotion.current
    LaunchedEffect(destination, motion) {
        if (motion.distance > 0 && ValueAnimator.areAnimatorsEnabled()) {
            progress.snapTo(0f)
            progress.animateTo(1f, tween(motion.ms(175)))
        } else progress.snapTo(1f)
    }
    return graphicsLayer {
        alpha = .52f + .48f * progress.value
        translationY = (1f - progress.value) * 9.dp.toPx() * motion.distance
    }
}
