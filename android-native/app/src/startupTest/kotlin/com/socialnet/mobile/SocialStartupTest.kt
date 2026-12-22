package com.socialnet.mobile
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.lifecycle.Lifecycle
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[34,35,36], qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class SocialStartupTest {
    @get:Rule val ui=createAndroidComposeRule<MainActivity>()
    private fun verify() {
        ui.waitForIdle()
        assertTrue(ui.activity.application is SocialnetApplication)
        assertEquals(Lifecycle.State.RESUMED, ui.activity.lifecycle.currentState)
        assertFalse(ui.activity.isFinishing)
        ui.onNodeWithText("Вход в SocialNet").assertIsDisplayed()
    }
    @Test fun firstLaunchAndRecreation() {
        verify()
        val scenario=ui.activityRule.scenario
        scenario.moveToState(Lifecycle.State.CREATED)
        scenario.moveToState(Lifecycle.State.RESUMED)
        verify()
        scenario.recreate()
        verify()
    }
    @Test fun registrationRequiresConsentAndCanReturnToLogin() {
        verify()
        ui.onNodeWithText("Создать аккаунт").performScrollTo().performClick()
        ui.onNodeWithText("Регистрация").assertIsDisplayed()
        ui.onNodeWithContentDescription("Имя").performTextInput("Анна")
        ui.onNodeWithContentDescription("Имя пользователя").performTextInput("anna_24")
        ui.onNodeWithContentDescription("Почта").performTextInput("anna@example.org")
        ui.onNodeWithContentDescription("Пароль").performTextInput("example-password")
        val submit = ui.onNodeWithText("Создать аккаунт")
        submit.performScrollTo().assertIsNotEnabled()
        val agreements = ui.onAllNodes(isToggleable())
        agreements.assertCountEquals(3)
        for (i in 0..2) {
            submit.assertIsNotEnabled()
            agreements[i].performScrollTo().performClick()
        }
        submit.assertIsEnabled()
        ui.onNodeWithText("Уже есть аккаунт? Войти").performScrollTo().performClick()
        verify()
    }
}
