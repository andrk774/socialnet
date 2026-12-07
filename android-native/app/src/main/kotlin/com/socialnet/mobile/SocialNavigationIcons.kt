package com.socialnet.mobile

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathBuilder
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/** SocialNet navigation glyphs: one 24-unit grid, rounded 1.8-unit strokes. */
internal object SocialNavigationIcons {
    private fun ImageVector.Builder.line(shade: Float = 0f, draw: PathBuilder.() -> Unit) = path(
        fill = SolidColor(Color.Black), fillAlpha = shade,
        stroke = SolidColor(Color.Black), strokeLineWidth = 1.8f,
        strokeLineCap = StrokeCap.Round, strokeLineJoin = StrokeJoin.Round, pathBuilder = draw,
    )
    private fun icon(name: String, active: Boolean): ImageVector = ImageVector.Builder(
        name = "SocialNet$name${if (active) "Selected" else "Outline"}",
        defaultWidth = 24.dp, defaultHeight = 24.dp, viewportWidth = 24f, viewportHeight = 24f,
    ).apply {
        val shade = if (active) .18f else 0f
        when (name) {
            "Home" -> {
                line(shade) {
                    moveTo(3.5f, 10f); lineTo(10.1f, 4.1f); curveTo(11.2f, 3.1f, 12.8f, 3.1f, 13.9f, 4.1f)
                    lineTo(20.5f, 10f); verticalLineTo(18.3f); curveTo(20.5f, 19.8f, 19.8f, 20.5f, 18.3f, 20.5f)
                    horizontalLineTo(5.7f); curveTo(4.2f, 20.5f, 3.5f, 19.8f, 3.5f, 18.3f); close()
                }
                line { moveTo(9.2f, 20.2f); verticalLineTo(15f); curveTo(9.2f, 12.2f, 14.8f, 12.2f, 14.8f, 15f); verticalLineTo(20.2f) }
            }
            "Search" -> {
                line(shade) {
                    moveTo(18.2f, 10.6f); curveTo(18.2f, 14.8f, 14.8f, 18.2f, 10.6f, 18.2f)
                    curveTo(6.4f, 18.2f, 3f, 14.8f, 3f, 10.6f); curveTo(3f, 6.4f, 6.4f, 3f, 10.6f, 3f)
                    curveTo(14.8f, 3f, 18.2f, 6.4f, 18.2f, 10.6f); close()
                }
                line { moveTo(16.2f, 16.2f); lineTo(21f, 21f) }
            }
            "Chats" -> {
                line(shade) {
                    moveTo(6.5f, 3.5f); horizontalLineTo(17.5f); curveTo(20f, 3.5f, 21f, 4.8f, 21f, 7.3f)
                    verticalLineTo(13.2f); curveTo(21f, 15.7f, 19.7f, 17f, 17.2f, 17f)
                    horizontalLineTo(9f); lineTo(3f, 21f); verticalLineTo(7.3f)
                    curveTo(3f, 4.8f, 4f, 3.5f, 6.5f, 3.5f); close()
                }
                line { moveTo(7.5f, 8.5f); horizontalLineTo(16.5f); moveTo(7.5f, 12f); horizontalLineTo(13f) }
            }
            "Clips" -> {
                line { moveTo(8f, 2.5f); horizontalLineTo(16f) }
                line(shade) {
                    moveTo(7f, 5.5f); horizontalLineTo(17f); curveTo(19f, 5.5f, 20f, 6.5f, 20f, 8.5f)
                    verticalLineTo(18.5f); curveTo(20f, 20.5f, 19f, 21.5f, 17f, 21.5f)
                    horizontalLineTo(7f); curveTo(5f, 21.5f, 4f, 20.5f, 4f, 18.5f)
                    verticalLineTo(8.5f); curveTo(4f, 6.5f, 5f, 5.5f, 7f, 5.5f); close()
                }
                line(if (active) 1f else 0f) { moveTo(10f, 10f); lineTo(15f, 13.5f); lineTo(10f, 17f); close() }
            }
            "Menu" -> {
                for (x in listOf(3.5f, 13.5f)) for (y in listOf(3.5f, 13.5f)) line(shade) {
                    moveTo(x + 2f, y); horizontalLineTo(x + 5f); quadTo(x + 7f, y, x + 7f, y + 2f)
                    verticalLineTo(y + 5f); quadTo(x + 7f, y + 7f, x + 5f, y + 7f)
                    horizontalLineTo(x + 2f); quadTo(x, y + 7f, x, y + 5f)
                    verticalLineTo(y + 2f); quadTo(x, y, x + 2f, y); close()
                }
            }
        }
    }.build()

    private val glyphs = listOf("Home", "Search", "Chats", "Clips", "Menu").associateWith { icon(it, false) to icon(it, true) }
    fun get(name: String, active: Boolean): ImageVector = glyphs.getValue(name).let { if (active) it.second else it.first }
}
