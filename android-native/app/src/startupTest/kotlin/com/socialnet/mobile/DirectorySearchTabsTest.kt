package com.socialnet.mobile

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.remember
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class DirectorySearchTabsTest {
    @get:Rule val ui=createComposeRule()

    @Test fun switchingTabsKeepsQueryAndRestoresPeopleFilters() {
        var target=""
        ui.setContent {
            val context=LocalContext.current
            val api=remember { SocialnetApi(context,"directory-tabs-fixture") }
            MaterialTheme { NativeDirectory(api,"search",{},{target=it}) }
        }
        ui.onNodeWithText("Люди").assertIsSelected()
        ui.onNodeWithContentDescription("Фильтры").assertIsDisplayed()
        ui.onNodeWithText("Фото и записи на карте").performClick()
        ui.runOnIdle { assertEquals("search/geo",target) }
        // One character is below the server search threshold and keeps the fixture offline.
        ui.onNode(hasSetTextAction()).performTextInput("А")
        ui.onNodeWithText("Маршруты").performScrollTo().performClick().assertIsSelected()
        ui.onNodeWithContentDescription("Фильтры").assertDoesNotExist()
        ui.onNodeWithText("Люди").performScrollTo().performClick().assertIsSelected()
        ui.onNodeWithContentDescription("Фильтры").assertIsDisplayed()
        ui.onNode(hasSetTextAction()).assertTextContains("А")
    }
}
