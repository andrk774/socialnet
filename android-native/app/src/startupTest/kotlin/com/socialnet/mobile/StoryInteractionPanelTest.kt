package com.socialnet.mobile

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w360dp-h800dp-xxhdpi")
class StoryInteractionPanelTest {
    @get:Rule val ui = createComposeRule()

    @Test fun pollEditorCapsTheNumberOfAnswersAndCanBeRemoved() {
        ui.setContent {
            var options by remember { mutableStateOf<List<String>?>(null) }
            MaterialTheme { Column { StoryPollEditor(options, true) { options = it } } }
        }
        ui.onNodeWithText("Добавить опрос").performClick()
        ui.onAllNodes(hasSetTextAction()).assertCountEquals(2)
        repeat(3) { ui.onNodeWithText("Ещё вариант").performClick() }
        ui.onAllNodes(hasSetTextAction()).assertCountEquals(5)
        ui.onNodeWithText("Ещё вариант").assertDoesNotExist()
        ui.onNodeWithContentDescription("Убрать вариант 2").performClick()
        ui.onAllNodes(hasSetTextAction()).assertCountEquals(4)
        ui.onNodeWithText("Убрать опрос").performClick()
        ui.onAllNodes(hasSetTextAction()).assertCountEquals(0)
    }

    @Test fun ownStoryShowsTotalsWithoutVotingAndKeepsAudioStoppedOnOpen() {
        val id = "7763ab89-9252-4f13-a47f-2738d2608cad"
        val song = JSONObject().put("id", id).put("title", "Трек").put("url", "/audio/$id.mp3")
        val story = JSONObject().put("views_count", 0).put("caption", "Куда?")
            .put("options", JSONArray(listOf("Север", "Юг"))).put("tallies", JSONArray(listOf(1, 2)))
        var actions = 0
        ui.setContent {
            val context = LocalContext.current
            val api = remember { SocialnetApi(context, "story-panel-test") }
            MaterialTheme {
                StoryInteraction(api, story, song, true, true, { actions++ }, null, { actions++ })
            }
        }
        ui.onNodeWithText("Голосов · 3 · Ваш опрос").assertIsDisplayed()
        ui.onNodeWithText("Север").assertIsNotEnabled()
        ui.onNodeWithText("Юг").assertIsNotEnabled()
        ui.onNodeWithContentDescription("Включить музыку").assertIsEnabled()
        ui.onNodeWithContentDescription("Приостановить музыку").assertDoesNotExist()
        ui.runOnIdle { assertEquals(0, actions) }
    }
}
