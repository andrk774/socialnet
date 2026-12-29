package com.socialnet.mobile

import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import com.socialnet.mobile.theme.MangoTheme
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w390dp-h844dp-port-xhdpi")
class IdeasScreenTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()
    private val changes = CopyOnWriteArrayList<String>()

    // No request leaves this fixture. This post has a video but no poster.
    private fun fixture(): SocialnetApi {
        val api = SocialnetApi(ui.activity, "ideas-test")
        var saved = false
        val client = api.networkClient().newBuilder().addInterceptor { chain ->
            val request = chain.request()
            val path = request.url.encodedPath.removePrefix("/api/v1")
            val data = when (path) {
                "/auth/refresh" -> """{"access_token":"test-only"}"""
                "/users/me" -> """{"id":12}"""
                "/feed/ideas/saved" -> if (saved) """{"collection_id":17,"post_ids":[42]}"""
                    else """{"collection_id":0,"post_ids":[]}"""
                "/feed/ideas/saved/42" -> {
                    changes.add(request.method)
                    saved = request.method == "PUT"
                    """{"collection_id":17,"saved":$saved}"""
                }
                "/feed/ideas" -> {
                    val label = when {
                        request.url.queryParameter("topic") == "nature" -> "Природа Урала"
                        request.url.queryParameter("mode") == "trending" -> "Хит недели"
                        request.url.queryParameter("mode") == "personal" -> "По интересам"
                        else -> "Рассвет"
                    }
                    val posts = if (request.url.queryParameter("q") != null) "[]"
                    else """[{"id":42,"videos":[{"title":"$label"}],"author":{"username":"test"}}]"""
                    """{"items":$posts,"topics":[{"id":"nature","title":"Природа"}]}"""
                }
                else -> throw AssertionError("Unexpected request $path")
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
                .code(200).message("OK").body(data.toResponseBody()).build()
        }.build()
        SocialnetApi::class.java.getDeclaredField("routedClient").apply {
            isAccessible = true
            set(api, client)
        }
        assertSame(client, api.networkClient())
        return api
    }

    private fun await(matcher: SemanticsMatcher) {
        ui.waitUntil(15_000) { ui.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty() }
        ui.onNode(matcher).assertIsDisplayed()
    }

    @Test fun onlyExplicitConfirmationRemovesThePost() {
        val api = fixture()
        ui.setContent { MangoTheme(darkTheme = true) { NativeIdeas(api) } }
        await(hasText("Рассвет"))
        await(hasText("Сохранённые · 0"))
        ui.onNodeWithContentDescription("Сохранить в «Идеи»").performClick()
        await(hasText("Сохранённые · 1"))
        ui.onNodeWithContentDescription("Убрать из сохранённых").performClick()
        ui.onNodeWithText("Отмена").performClick()
        assertEquals(listOf("PUT"), changes.toList())
        ui.onNodeWithContentDescription("Убрать из сохранённых").performClick()
        ui.onNodeWithText("Убрать").performClick()
        await(hasText("Сохранённые · 0"))
        assertEquals(listOf("PUT", "DELETE"), changes.toList())
    }

    @Test fun modeTopicAndEmptySearchCanBeReset() {
        val api = fixture()
        ui.setContent { MangoTheme(darkTheme = false) { NativeIdeas(api) } }
        await(hasText("Рассвет"))
        ui.onNodeWithText("В тренде").performClick()
        await(hasText("Хит недели"))
        ui.onNodeWithText("Для вас").performClick()
        await(hasText("По интересам"))
        ui.onNodeWithText("Природа").performClick()
        await(hasText("Природа Урала"))
        ui.onNode(hasSetTextAction()).performTextInput("нет результатов")
        await(hasText("Сбросить фильтры"))
        ui.onNodeWithText("Сбросить фильтры").performClick()
        await(hasText("По интересам"))
    }
}
