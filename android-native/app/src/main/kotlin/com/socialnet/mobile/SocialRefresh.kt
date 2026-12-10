package com.socialnet.mobile

import androidx.compose.animation.Crossfade
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp

/** One refresh gesture/indicator for native lists; content remains visible during requests. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SocialRefreshBox(
    refreshing: Boolean,
    onRefresh: () -> Unit,
    modifier: Modifier = Modifier,
    content: @Composable BoxScope.() -> Unit,
) {
    val state = rememberPullToRefreshState()
    PullToRefreshBox(isRefreshing = refreshing, onRefresh = onRefresh, modifier = modifier, state = state,
        indicator = {
            if (refreshing || state.distanceFraction > 0f) {
                Surface(
                    modifier = Modifier.align(Alignment.TopCenter).graphicsLayer {
                        val amount = state.distanceFraction.coerceIn(0f, 1f)
                        alpha = amount
                        translationY = 12.dp.toPx() - (1f - amount) * 60.dp.toPx()
                        scaleX = .86f + .14f * amount
                        scaleY = scaleX
                    }.semantics { stateDescription = if (refreshing) "Обновляем" else "Потяните вниз для обновления" },
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    shadowElevation = 5.dp,
                ) {
                    Row(Modifier.heightIn(min = 44.dp).padding(horizontal = 18.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Crossfade(targetState = refreshing, animationSpec = tween(160), label = "refresh-icon") { active ->
                            if (active) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp,
                                color = MaterialTheme.colorScheme.onPrimaryContainer)
                            else Icon(Icons.Outlined.Refresh, null, Modifier.size(20.dp).graphicsLayer {
                                rotationZ = state.distanceFraction.coerceIn(0f, 1f) * 240f
                            })
                        }
                        Text(if (refreshing) "Обновляем…" else if (state.distanceFraction >= 1f) "Отпустите для обновления" else "Потяните вниз",
                            style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }, content = content)
}

@Composable
internal fun RefreshAction(refreshing: Boolean, enabled: Boolean = true, onClick: () -> Unit) {
    IconButton(onClick = onClick, enabled = enabled && !refreshing) {
        if (refreshing) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
        else Icon(Icons.Outlined.Refresh, "Обновить")
    }
}
