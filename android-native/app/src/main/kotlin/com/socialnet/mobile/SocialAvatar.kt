package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private val avatarTones = listOf(
    Color(0xFF215BA6) to Color(0xFF49368A),
    Color(0xFF6B3BA1) to Color(0xFF953670),
    Color(0xFF00746F) to Color(0xFF125273),
    Color(0xFF99522C) to Color(0xFF913550),
)

@Composable
internal fun SocialAvatar(api: SocialnetApi, url: String, name: String, size: Dp = 44.dp, round: Boolean = false) {
    val shape = if (round) CircleShape else RoundedCornerShape(size * .28f)
    val photo = url.isNotBlank() && url != "null"
    val large = size >= 80.dp
    val backdrop = remember(name) {
        val (top, bottom) = avatarTones[Math.floorMod(name.hashCode(), avatarTones.size)]
        Brush.linearGradient(listOf(top, bottom))
    }
    val background = if (photo) Modifier.background(MaterialTheme.colorScheme.primaryContainer)
        else Modifier.background(backdrop)
    Box(Modifier.size(size).clip(shape).then(background), contentAlignment = Alignment.Center) {
        if (photo) {
            RemoteArtwork(api, url, Modifier.fillMaxSize())
        } else {
            val showPair = size >= 44.dp && (large || androidx.compose.ui.platform.LocalDensity.current.fontScale <= 1.2f)
            val initials = remember(name, showPair) {
                name.splitToSequence(' ').filter { it.isNotBlank() }.take(if (showPair) 2 else 1)
                    .joinToString("") { it.substring(0, it.offsetByCodePoints(0, 1)) }.uppercase()
            }
            Text(initials, maxLines = 1, style = if (large) MaterialTheme.typography.headlineMedium
                else MaterialTheme.typography.titleMedium, color = Color.White)
        }
    }
}
