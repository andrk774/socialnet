package com.socialnet.mobile

import android.app.PendingIntent
import android.content.*
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

internal fun shortPostDate(iso: String, locale: Locale, zone: ZoneId = ZoneId.systemDefault()): String =
    runCatching {
        val format = DateTimeFormatter.ofPattern(if (locale.language == "en") "MMM d" else "d MMM", locale)
        Instant.parse(iso).atZone(zone).format(format).trimEnd('.')
    }.getOrDefault("")

internal fun postCounter(count: Int): String = when {
    count >= 1_000_000_000 -> "${count / 1_000_000_000}B"
    count >= 1_000_000 -> "${count / 1_000_000}M"
    count >= 10_000 -> "${count / 1_000}K"
    else -> count.coerceAtLeast(0).toString()
}

// Android calls the single-use sender on target selection. A cancelled chooser
// makes no request. The immutable callback contains only our original post ID.
@Composable
internal fun rememberPostShare(onShared: (Long) -> Unit): (Long) -> Unit {
    val context = LocalContext.current
    val shareTitle = stringResource(R.string.post_row_share)
    val callback by rememberUpdatedState(onShared)
    val action = remember { "${context.packageName}.SHARE.${UUID.randomUUID()}" }
    DisposableEffect(context, action) {
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                intent.getLongExtra("post", 0L).takeIf { it > 0 }?.let(callback)
            }
        }
        ContextCompat.registerReceiver(context, receiver, IntentFilter(action), ContextCompat.RECEIVER_NOT_EXPORTED)
        onDispose { context.unregisterReceiver(receiver) }
    }
    return { id ->
        val notice = Intent(action).setPackage(context.packageName).putExtra("post", id)
        val flags = PendingIntent.FLAG_ONE_SHOT or PendingIntent.FLAG_CANCEL_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val sender = PendingIntent.getBroadcast(context, 0, notice, flags).intentSender
        val send = Intent(Intent.ACTION_SEND).setType("text/plain")
            .putExtra(Intent.EXTRA_TEXT, postLink(id))
        context.startActivity(Intent.createChooser(send, shareTitle, sender))
    }
}

internal fun postLink(id: Long) = BuildConfig.SERVER_URL.trimEnd('/') + "/p/$id"

@Composable
internal fun PostActions(
    date: String, liked: Boolean, likes: Int, comments: Int, shares: Int,
    pending: Boolean, onLike: () -> Unit, onLikes: () -> Unit,
    onComments: () -> Unit, onShare: () -> Unit, onOpen: () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    val locale = LocalConfiguration.current.locales[0]
    val stamp = remember(date, locale) { shortPostDate(date, locale) }
    val style = MaterialTheme.typography.bodyMedium.copy(
        fontSize = 15.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp
    )
    val likeLabel = stringResource(if (liked) R.string.post_row_likes else R.string.post_row_like)
    val likesLabel = stringResource(R.string.post_row_likes)
    val openLabel = stringResource(R.string.post_row_open)
    val ink = colors.onSurface.copy(alpha = .87f)
    @Composable fun counter(icon: Int, label: String, count: Int, click: () -> Unit) {
        Row(Modifier.heightIn(min = 48.dp).clickable(role = Role.Button, onClick = click)
            .semantics { contentDescription = "$label, $count" }.padding(horizontal = 6.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Icon(painterResource(icon), null, tint = ink)
            Spacer(Modifier.width(5.dp))
            Text(postCounter(count), style = style, color = ink, maxLines = 1)
        }
    }
    Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        Row(Modifier.weight(1f).horizontalScroll(rememberScrollState()), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.clickable(enabled = !pending, role = Role.Button, onClick = onLike)
                .size(width = 32.dp, height = 48.dp).padding(start = 6.dp), contentAlignment = Alignment.Center) {
                if (liked) Icon(Icons.Filled.Favorite, likeLabel, Modifier.size(23.dp), tint = Color(0xFFE64646))
                else Icon(painterResource(R.drawable.ic_post_heart), likeLabel, tint = ink)
            }
            Box(Modifier.clickable(role = Role.Button, onClick = onLikes)
                .semantics { contentDescription = "$likesLabel, $likes" }
                .heightIn(min = 48.dp).padding(start = 2.dp, end = 6.dp), contentAlignment = Alignment.Center) {
                Text(postCounter(likes), style = style, color = ink, maxLines = 1)
            }
            counter(R.drawable.ic_post_comment, stringResource(R.string.post_row_comments), comments, onComments)
            counter(R.drawable.ic_post_share, stringResource(R.string.post_row_share), shares, onShare)
        }
        if (stamp.isNotEmpty()) Box(Modifier.clickable(role = Role.Button, onClick = onOpen)
            .semantics { contentDescription = "$openLabel, $stamp" }
            .heightIn(min = 48.dp).padding(start = 6.dp), contentAlignment = Alignment.CenterEnd) {
            Text(stamp, style = style, color = colors.onSurface.copy(alpha = .55f), maxLines = 1)
        }
    }
}
