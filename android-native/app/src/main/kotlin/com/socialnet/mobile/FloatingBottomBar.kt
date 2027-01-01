package com.socialnet.mobile

import androidx.compose.animation.*
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.TextAutoSize
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.*
import kotlin.math.abs
import kotlin.math.roundToInt

private val rise = 32.dp
private val ink = Color(0xFF03212B)

/** The shoulders meet the circle tangentially at 150° and 30°. */
private fun Path.panel(width: Float, height: Float, top: Float, cx: Float, r: Float, corner: Float) {
    rewind()
    val left = minOf(corner, cx - 1.25f * r)
    val right = minOf(corner, width - cx - 1.25f * r)
    moveTo(0f, top + left)
    quadraticTo(0f, top, left, top)
    lineTo(maxOf(left, cx - 1.48f * r), top)
    quadraticTo(cx - 1.1547f * r, top, cx - .8660254f * r, top + .5f * r)
    arcTo(Rect(Offset(cx, top), r), 150f, -120f, false)
    quadraticTo(cx + 1.1547f * r, top, minOf(width - right, cx + 1.48f * r), top)
    lineTo(width - right, top)
    quadraticTo(width, top, width, top + right)
    lineTo(width, height - corner)
    quadraticTo(width, height, width - corner, height)
    lineTo(corner, height)
    quadraticTo(0f, height, 0f, height - corner)
    close()
}

@Composable
internal fun FloatingBottomBar(
    items: List<String>, selected: String, unread: Int, onSelect: (String) -> Unit,
) {
    val dark = MaterialTheme.colorScheme.surface.luminance() < .5f
    val foreground = if (dark) Color(0xFFE0FFFC) else ink
    val motion = com.socialnet.mobile.theme.LocalMotion.current
    val activeIndex = items.indexOf(selected).coerceAtLeast(0)
    val position by animateFloatAsState(activeIndex.toFloat(), tween(motion.ms(420)), label = "Положение выемки")
    BoxWithConstraints(
        Modifier.fillMaxWidth().windowInsetsPadding(NavigationBarDefaults.windowInsets)
            .padding(horizontal = 10.dp).padding(bottom = 6.dp),
    ) {
        // Keep the first and last cutouts clear of the corners even after a resize.
        val edge = ((maxWidth - 48.dp * items.size) / 2).coerceIn(0.dp, 16.dp)
        val cell = (maxWidth - edge * 2) / items.size
        val radius = minOf(31.dp, (edge + cell / 2 - 8.dp).coerceAtLeast(0.dp) / 1.25f)
        val body = maxOf(60.dp, radius + 8.dp + with(LocalDensity.current) { 16.sp.toDp() })
        val glyph = minOf(26.dp, radius)
        val interactions = remember(items) { items.map { MutableInteractionSource() } }
        val pressed by interactions[activeIndex].collectIsPressedAsState()
        val scale by animateFloatAsState(if (pressed) 1f - .1f * motion.distance else 1f, tween(motion.ms(110)), label = "Нажатие")
        Box(
            Modifier.fillMaxWidth().height(rise + body).drawWithCache {
                val path = Path()
                val top = rise.toPx()
                val r = radius.toPx()
                val bubble = r * .855f
                val colors = if (dark) listOf(Color(0xFF006068), Color(0xFF153C51), Color(0xFF202F48))
                    else listOf(Color(0xFF02EEE7), Color(0xFF68F5F1), Color(0xFFD3FAF6))
                val fill = Brush.linearGradient(colors, Offset(0f, top), Offset(size.width, size.height))
                val glass = Brush.verticalGradient(
                    listOf(Color(0xFF00F2EB), if (dark) Color(0xFF81F4F1) else Color(0xFFE2FAFF)),
                    top - bubble, top + bubble,
                )
                val border = if (dark) Color(0xFF65EAE0).copy(alpha = .35f) else ink.copy(alpha = .10f)
                val outline = Stroke(1.dp.toPx())
                onDrawBehind {
                    val x = edge.toPx() + cell.toPx() * (position + .5f)
                    val center = Offset(if (layoutDirection == LayoutDirection.Rtl) size.width - x else x, top)
                    path.panel(size.width, size.height, top, center.x, r, 12.dp.toPx())
                    drawPath(path, fill)
                    drawPath(path, border, style = outline)
                    drawCircle(glass, bubble * scale, center)
                    drawCircle(border, bubble * scale, center, style = outline)
                }
            },
        ) {
            // Read motion in the layout/draw phases. The notch and its icon share one clock.
            AnimatedContent(
                targetState = selected,
                modifier = Modifier.offset {
                    IntOffset((edge.toPx() + cell.toPx() * (position + .5f) - glyph.toPx() / 2).roundToInt(),
                        (rise.toPx() - glyph.toPx() / 2).roundToInt())
                }.size(glyph).graphicsLayer { scaleX = scale; scaleY = scale },
                transitionSpec = {
                    (fadeIn(tween(motion.ms(160), motion.ms(70))) + scaleIn(tween(motion.ms(220), motion.ms(60)), .65f)) togetherWith
                        (fadeOut(tween(motion.ms(100))) + scaleOut(tween(motion.ms(100)), .65f))
                },
                label = "Значок раздела",
            ) { name ->
                Icon(destinationIcon(name, true), null, Modifier.size(glyph), tint = ink)
            }
            Row(Modifier.fillMaxSize().padding(horizontal = edge).selectableGroup()) {
                items.forEachIndexed { index, name ->
                    key(name) {
                        val active = name == selected
                        val down by interactions[index].collectIsPressedAsState()
                        val lift by animateFloatAsState(if (active) 1f else 0f, tween(motion.ms(245)), label = "Подъём")
                        val press by animateFloatAsState(if (down) 1f - .16f * motion.distance else 1f, tween(motion.ms(100)), label = "Касание")
                        Box(
                            Modifier.weight(1f).fillMaxHeight().selectable(
                                selected = active, interactionSource = interactions[index], indication = null,
                                role = Role.Tab, onClick = { onSelect(name) },
                            ).semantics { contentDescription = name }.padding(top = rise),
                            contentAlignment = Alignment.Center,
                        ) {
                            BadgedBox(
                                badge = { ChatBadge(name, unread, Modifier.offset(x = 4.dp, y = (-11).dp)) },
                                modifier = Modifier.graphicsLayer { translationY = -body.toPx() / 2 * lift },
                            ) {
                                Icon(destinationIcon(name, false), null, tint = foreground,
                                    modifier = Modifier.size(24.dp).graphicsLayer {
                                        val distance = abs(position - index)
                                        // Hand off to the icon in the circle before the two layers overlap.
                                        alpha = (1f - 2.5f * lift).coerceAtLeast(0f) *
                                            ((distance - .26f) / .55f).coerceIn(0f, 1f)
                                        scaleX = press * (1f - lift * .3f)
                                        scaleY = scaleX
                                    })
                            }
                            androidx.compose.animation.AnimatedVisibility(
                                visible = active, modifier = Modifier.offset(y = radius / 2),
                                enter = fadeIn(tween(motion.ms(170), motion.ms(170))) + slideInVertically(tween(motion.ms(190), motion.ms(150))) { it / 3 },
                                exit = fadeOut(tween(motion.ms(90))) + slideOutVertically(tween(motion.ms(90))) { it / 3 },
                            ) {
                                BasicText(
                                    destinationCaption(name),
                                    Modifier.requiredWidth(cell + 18.dp).clearAndSetSemantics {},
                                    style = MaterialTheme.typography.labelMedium.copy(
                                        color = foreground, textAlign = TextAlign.Center,
                                        fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp,
                                    ),
                                    autoSize = TextAutoSize.StepBased(9.sp, 13.sp, .5.sp),
                                    maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
