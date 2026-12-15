package com.socialnet.mobile

import android.content.Context
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.socialnet.mobile.theme.MangoTheme
import com.socialnet.mobile.theme.accentColors
import com.socialnet.mobile.theme.appearance
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w360dp-h800dp-xxhdpi")
class AndroidPersonalizationTest {
    @get:Rule val ui = createComposeRule()

    @Test fun navigationUpdatesImmediatelyAndKeepsTheChatBadge() {
        val context = RuntimeEnvironment.getApplication()
        var opened = ""
        ui.setContent {
            MangoTheme {
                Column {
                    PanelSettings()
                    SocialBottomBar("Чаты", 132) { opened = it }
                }
            }
        }
        ui.onNodeWithContentDescription("Заменить Поиск").performClick()
        ui.onNodeWithText("Друзья").performClick()
        ui.onNodeWithContentDescription("Друзья выше").performClick()
        ui.onNodeWithContentDescription("Друзья").performClick()
        ui.runOnIdle {
            assertEquals("Друзья", opened)
            assertEquals("Друзья", parseTabs(context.appearance().getString("tabs", "")!!).first())
        }
        ui.onNodeWithText("99+", useUnmergedTree = true).assertIsDisplayed()
        ui.onNodeWithText("Восстановить порядок").performClick()
        ui.onNodeWithContentDescription("Поиск").assertIsDisplayed()
    }

    @Test fun darkAndLightAccentFollowPreferences() {
        val prefs = RuntimeEnvironment.getApplication().appearance()
        prefs.edit().putString("theme", "dark").putString("accent", "jade").apply()
        var accent = androidx.compose.ui.graphics.Color.Unspecified
        ui.setContent { MangoTheme { accent = MaterialTheme.colorScheme.primary } }
        ui.runOnIdle {
            assertEquals(accentColors("jade", true).primary, accent)
            prefs.edit().putString("theme", "light").putString("accent", "plum").apply()
        }
        ui.runOnIdle { assertEquals(accentColors("plum", false).primary, accent) }
    }

    @Test fun legacyDiagnosticsPreferenceIsNotConsentAndNewConsentIsAccountBound() {
        val context = RuntimeEnvironment.getApplication()
        val prefs = context.getSharedPreferences("auto-diagnostics", Context.MODE_PRIVATE)
        prefs.edit().putBoolean("enabled", true).putString("owner", "1").commit()
        assertFalse(AutoDiagnostics.enabled(context))
        prefs.edit().putString("consent-owner-v2", "1").commit()
        assertTrue(AutoDiagnostics.enabled(context))
        AutoDiagnostics.owner(context, "2")
        assertFalse(AutoDiagnostics.enabled(context))
        AutoDiagnostics.owner(context, "1")
        assertFalse(AutoDiagnostics.enabled(context))
    }

    @Test fun unlockGrantEndsWhenLastProtectedActivityStops() {
        AppLock.start()
        AppLock.allow()
        AppLock.start()
        AppLock.stop()
        assertTrue(AppLock.granted)
        AppLock.stop()
        assertFalse(AppLock.granted)
        AppLock.allow()
        assertFalse(AppLock.granted)
    }
}
