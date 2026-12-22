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
class DirectoryFiltersTest {
    @get:Rule val ui=createComposeRule()

    @Test fun searchFiltersKeepTheirHeaderFixedDuringTextEntryAndScrolling() {
        ui.setContent {
            val context=LocalContext.current
            val api=remember { SocialnetApi(context,"directory-fixture") }
            MaterialTheme { NativeDirectory(api,"search",{},{}) }
        }
        ui.onNodeWithContentDescription("Фильтры").performClick()
        val close=ui.onNodeWithContentDescription("Закрыть фильтры")
        val action=ui.onNodeWithText("Показать результаты")
        fun verifyPositions():List<Float> {
            ui.waitForIdle()
            val top=close.assertIsDisplayed().fetchSemanticsNode()
            val bottom=action.assertIsDisplayed().fetchSemanticsNode()
            // IME focus changes the dialog's measured height, even by 1px on Robolectric.
            // Verify each control against its own edge of the usable window.
            return listOf(top.boundsInWindow.top,requireNotNull(bottom.parent).boundsInWindow.bottom-bottom.boundsInWindow.bottom)
        }
        val before=verifyPositions()
        val city=ui.onNode(hasSetTextAction() and hasText("Город"))
        city.performClick()
        var firstY:Float?=null
        for(letter in "Казань"){
            city.performTextInput(letter.toString())
            assertEquals(before,verifyPositions())
            val y=action.fetchSemanticsNode().boundsInWindow.top
            if(firstY==null)firstY=y
            assertEquals(firstY,y)
        }
        ui.onNodeWithText("По алфавиту").performScrollTo().assertIsDisplayed()
        assertEquals(before,verifyPositions())
        ui.onNodeWithText("Казань").performScrollTo().assertIsDisplayed()
        assertEquals(before,verifyPositions())
        close.performClick()
        close.assertDoesNotExist()
    }
}
