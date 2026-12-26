package com.socialnet.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.socialnet.mobile.theme.MangoTheme
import com.socialnet.mobile.theme.appearance
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w390dp-h844dp-port-notnight-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class BottomBarTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private fun capture(tag: String) {
        val dir = System.getProperty("mango.test.screens") ?: return
        ui.runOnIdle {
            val view = ui.activity.findViewById<android.view.View>(android.R.id.content)
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(Canvas(bitmap))
            File(dir, "navbar-$tag.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }

    private fun tab(name: String) = ui.onNodeWithContentDescription(name)
    private fun checkBadge() = ui.onNodeWithText("99+", useUnmergedTree = true).assertIsDisplayed()

    @Test fun styleSurvivesRecompositionWithoutReplacingCustomTabsOrBadge() {
        val prefs = ui.activity.appearance()
        val order = "Друзья|Главная|Чаты|Музыка|Меню"
        prefs.edit().putString("tabs", order).remove("bottom_bar").apply()
        var generation by mutableIntStateOf(0)
        ui.setContent {
            key(generation) {
                MangoTheme {
                    Surface(Modifier.fillMaxSize()) {
                        Column {
                            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(16.dp)) {
                                PanelSettings()
                            }
                            SocialBottomBar("Чаты", 132) {}
                        }
                    }
                }
            }
        }
        ui.onNodeWithText("Плавающая").assertIsSelected()
        tab("Чаты").assertIsSelected()
        checkBadge()
        ui.onAllNodesWithText("Друзья", useUnmergedTree = true).assertCountEquals(1)
        capture("settings")
        ui.onNodeWithText("Классическая").performClick()
        ui.runOnIdle {
            assertEquals("classic", prefs.getString("bottom_bar", null))
            generation++
        }
        ui.onNodeWithText("Классическая").assertIsSelected()
        tab("Чаты").assertIsSelected()
        checkBadge()
        ui.onAllNodesWithText("Друзья", useUnmergedTree = true).assertCountEquals(2)
        capture("classic")
        ui.runOnIdle { prefs.edit().putString("theme", "dark").apply() }
        ui.onNodeWithText("Классическая").assertIsSelected()
        capture("classic-dark")
        ui.onNodeWithText("Плавающая").performClick().assertIsSelected()
        ui.runOnIdle {
            assertEquals("floating", prefs.getString("bottom_bar", null))
            assertEquals(order, prefs.getString("tabs", null))
        }
        tab("Друзья").assertIsDisplayed()
        checkBadge()
    }

    private fun showBar(initial: String, scale: Float = 1f) {
        ui.setContent {
            var selected by remember { mutableStateOf(initial) }
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, scale)) {
                MangoTheme {
                    Surface(Modifier.fillMaxSize()) {
                        Box(contentAlignment = Alignment.BottomCenter) {
                            SocialBottomBar(selected, 132) { selected = it }
                        }
                    }
                }
            }
        }
    }

    @Test fun changingTargetDuringFlightAndSwitchingThemeKeepsSelection() {
        val prefs = ui.activity.appearance()
        prefs.edit().putString("theme", "light").apply()
        showBar("Главная")
        tab("Главная").assertIsSelected()
        capture("light")
        ui.mainClock.autoAdvance = false
        try {
            tab("Меню").performClick()
            ui.mainClock.advanceTimeBy(160)
            tab("Меню").assertIsSelected()
            capture("transition")
            tab("Чаты").performClick()
        } finally {
            ui.mainClock.autoAdvance = true
        }
        tab("Чаты").assertIsSelected()
        tab("Меню").assertIsNotSelected()
        checkBadge()
        ui.runOnIdle { prefs.edit().putString("theme", "dark").apply() }
        tab("Чаты").assertIsSelected()
        checkBadge()
        capture("dark")
        tab("Меню").performClick().assertIsSelected()
        capture("dark-end")
    }

    @Test @Config(qualifiers = "ru-rRU-w320dp-h568dp-port-notnight-xhdpi")
    fun liftedIconKeepsItsTouchTargetInMirroredLayout() {
        var taps = 0
        ui.setContent {
            CompositionLocalProvider(
                LocalDensity provides Density(LocalDensity.current.density, 2f),
                LocalLayoutDirection provides LayoutDirection.Rtl,
            ) {
                MangoTheme {
                    Surface(Modifier.fillMaxSize()) {
                        Box(contentAlignment = Alignment.BottomCenter) {
                            SocialBottomBar("Главная", 105) { if (it == "Главная") taps++ }
                        }
                    }
                }
            }
        }
        tab("Главная").performTouchInput { click(Offset(center.x, 28.dp.toPx())) }
        ui.runOnIdle { assertEquals(1, taps) }
        checkBadge()
        capture("mirrored")
    }

    @Test @Config(qualifiers = "ru-rRU-w320dp-h568dp-port-notnight-xhdpi")
    fun hiddenDestinationSelectsMenuInReorderedNarrowBarWithLargeText() {
        val tabs = listOf("Уведомления", "Меню", "Главная", "Музыка", "Чаты")
        ui.activity.appearance().edit().putString("tabs", tabs.joinToString("|")).apply()
        showBar("Поиск", scale = 1.4f)
        tab("Меню").assertIsSelected()
        tabs.forEach { tab(it).assertIsDisplayed().assertWidthIsAtLeast(48.dp).assertHeightIsAtLeast(48.dp) }
        tab("Уведомления").performClick().assertIsSelected()
        checkBadge()
        capture("narrow")
        tab("Чаты").performClick().assertIsSelected()
        checkBadge()
        capture("narrow-end")
    }
}
