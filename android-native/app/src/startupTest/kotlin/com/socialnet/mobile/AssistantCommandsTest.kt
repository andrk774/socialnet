package com.socialnet.mobile

import android.content.Intent
import android.provider.AlarmClock
import androidx.activity.ComponentActivity
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w360dp-h780dp-port-notnight-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AssistantCommandsTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    @Test fun devicesAreExplicitWritableSwitchesOnly() {
        val props = org.json.JSONObject("""{"relay":{"type":"boolean","settable":true},"light":{"type":"boolean","settable":false},"lock":{"type":"boolean","settable":true}}""")
        val d = org.json.JSONObject().put("my_role","control").put("id","d0123456789abcdef").put("name","Лампа")
            .put("provisioned",true).put("meta",org.json.JSONObject().put("props",props))
        val reply = org.json.JSONObject().put("devices", org.json.JSONArray().put(d))
        assertEquals(listOf(HomeControl("d0123456789abcdef","relay","Лампа")), homeControls(reply))
        d.put("my_role","view")
        assertTrue(homeControls(reply).isEmpty())
        d.put("my_role","owner").put("provisioned",false)
        assertTrue(homeControls(reply).isEmpty())
    }
    @Test fun externalActionsAlwaysUseSystemUi() {
        fun intent(raw: String) = externalCommand(parseRoutineStep(raw)!!)!!
        assertEquals(Intent.ACTION_DIAL, intent("позвони +71234567890").action)
        val message = intent("смс Буду позже")
        assertEquals(Intent.ACTION_SENDTO, message.action)
        assertEquals("Буду позже", message.getStringExtra("sms_body"))
        assertEquals("smsto:", message.dataString)
        val timer = intent("таймер 5")
        assertEquals(300, timer.getIntExtra(AlarmClock.EXTRA_LENGTH, 0))
        assertFalse(timer.getBooleanExtra(AlarmClock.EXTRA_SKIP_UI, true))
        val alarm = intent("Будильник 7:30")
        assertEquals(7, alarm.getIntExtra(AlarmClock.EXTRA_HOUR, 0))
        assertFalse(alarm.getBooleanExtra(AlarmClock.EXTRA_SKIP_UI, true))
        assertTrue(intent("маршрут до Дом & офис").dataString!!.contains("%26"))
        assertEquals(starterRoutines, loadRoutines(encodeRoutines(starterRoutines)))
        assertTrue(loadRoutines("[]").isEmpty())
        assertEquals(starterRoutines, loadRoutines("not json"))
    }

    @Test fun createAliasThenCheckDrivingAndCancelSms() {
        ui.setContent { MaterialTheme { AssistantCommands(49, onClose = {}) } }
        ui.onNodeWithText("Создать сценарий").performScrollTo().performClick()
        ui.onAllNodes(hasSetTextAction())[0].performTextInput("Домой")
        ui.onAllNodes(hasSetTextAction())[1].performTextInput("СМС Уже еду")
        ui.onNodeWithText("Сохранить").performScrollTo().performClick()
        ui.onNodeWithText("Домой").performScrollTo().performClick()
        ui.onNodeWithText("Подтвердите команду").assertExists()
        ui.onNodeWithText("Отмена").performClick()
        ui.onAllNodesWithText("За рулём")[0].performScrollTo().performClick()
        ui.onNodeWithText("Сказать команду", substring = true).assertExists()
        ui.onNodeWithText("Позвонить").assertExists()
        ui.onNodeWithContentDescription("Закрыть").performClick()
        ui.onNodeWithContentDescription("Изменить Домой").performScrollTo().performClick()
        ui.onNodeWithText("Удалить сценарий").performScrollTo().performClick()
        ui.onNodeWithText("Удалить").performClick()
        ui.onNodeWithText("Домой").assertDoesNotExist()
    }
}
