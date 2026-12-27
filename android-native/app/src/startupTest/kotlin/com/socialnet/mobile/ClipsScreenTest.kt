package com.socialnet.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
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
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.util.concurrent.CopyOnWriteArrayList

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w390dp-h844dp-port-night-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class ClipsScreenTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private val changes = CopyOnWriteArrayList<String>()

    // Replace the transport for this instance only. No request may leave the test.
    private fun fixture(twoClips: Boolean = false): SocialnetApi {
        val api = SocialnetApi(ui.activity, "clips-test")
        val client = api.networkClient().newBuilder().addInterceptor { chain ->
            val request = chain.request()
            val path = request.url.encodedPath.removePrefix("/api/v1")
            val data = when (path) {
                "/auth/refresh" -> """{"access_token":"test-only"}"""
                "/users/me" -> """{"id":10,"username":"studio"}"""
                "/clips" -> if (request.url.queryParameter("mode") == "subscriptions") """{"items":[]}"""
                else if (twoClips) """{"items":[
                  {"id":41,"text":"Первый ролик","author":{"username":"first"},"videos":[{"id":"one"}]},
                  {"id":42,"text":"Второй ролик","author":{"username":"second"},"videos":[{"id":"two"}]}]}"""
                else """{"items":[{"id":47,"text":"Первая поездка к морю",
                  "author":{"id":10,"username":"studio"},"liked_by_me":true,"my_reaction":"laugh","likes_count":72000,"comments_count":1200,
                  "videos":[{"id":"demo","mp4_url":"/media/demo.mp4"}]}]}"""
                "/posts/47/like" -> {
                    changes.add(request.method + " " + path)
                    """{"liked_by_me":true,"likes_count":72001}"""
                }
                "/bookmarks/post/47" -> {
                    changes.add(request.method + " " + path)
                    "{}"
                }
                else -> throw AssertionError("Unexpected request: $path")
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

    private fun awaitNode(matcher: SemanticsMatcher) {
        ui.waitUntil(timeoutMillis = 10_000) {
            ui.onAllNodes(matcher).fetchSemanticsNodes().isNotEmpty()
        }
        ui.onNode(matcher).assertIsDisplayed()
    }

    private fun capture() {
        val folder = System.getProperty("mango.test.screens") ?: return
        ui.runOnIdle {
            val view = ui.activity.findViewById<android.view.View>(android.R.id.content)
            val image = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            try {
                view.draw(Canvas(image))
                File(folder, "clips-controls.png").outputStream().use {
                    check(image.compress(Bitmap.CompressFormat.PNG, 100, it))
                }
            } finally { image.recycle() }
        }
    }

    @Test fun controlsUsePostIdAndBackRestoresFeedBeforeExiting() {
        // Data saver leaves the cover on screen and avoids a real media decoder.
        ui.activity.storageOptions().edit().putBoolean("save-data", true).apply()
        val api = fixture()
        var exits = 0
        ui.setContent { MangoTheme(darkTheme = true) { NativeClips(api) { exits++ } } }
        awaitNode(hasText("@studio"))
        ui.onNodeWithText("Ремикс").assertDoesNotExist()
        ui.onNodeWithText("Загрузить клип").assertIsDisplayed()
        ui.onNodeWithText("72 тыс.").assertIsDisplayed()
        ui.onNodeWithText("1,2 тыс.").assertIsDisplayed()
        ui.onNodeWithContentDescription("Поделиться клипом").assertIsDisplayed()
        ui.onNodeWithContentDescription("Выключить звук клипа").performClick()
        ui.onNodeWithContentDescription("Включить звук клипа").assertIsDisplayed()
        ui.onNodeWithContentDescription("Нравится").performClick()
        awaitNode(hasContentDescription("Убрать отметку Нравится"))
        ui.onNodeWithContentDescription("Сохранить в закладки").performClick()
        awaitNode(hasContentDescription("Убрать из закладок"))
        capture()
        ui.onNodeWithContentDescription("Убрать из закладок").performClick()
        awaitNode(hasContentDescription("Сохранить в закладки"))
        assertEquals(listOf("POST /posts/47/like", "PUT /bookmarks/post/47", "DELETE /bookmarks/post/47"), changes.toList())
        ui.onNodeWithText("Для вас").performClick()
        awaitNode(hasText("В подписках пока нет клипов"))
        ui.onNodeWithContentDescription("Назад").performClick()
        awaitNode(hasText("@studio"))
        ui.runOnIdle { assertEquals(0, exits) }
        ui.onNodeWithContentDescription("Назад").performClick()
        ui.runOnIdle { assertEquals(1, exits) }
    }

    @Test fun swipeSwitchesClipAndKeepsSoundPreference() {
        ui.activity.storageOptions().edit().putBoolean("save-data", true).apply()
        val api = fixture(twoClips = true)
        ui.setContent { MangoTheme(darkTheme = false) { NativeClips(api) } }
        awaitNode(hasText("@first"))
        ui.onNodeWithContentDescription("Выключить звук клипа").performClick()
        ui.onRoot().performTouchInput { swipeUp() }
        ui.waitForIdle()
        awaitNode(hasText("@second"))
        ui.onNodeWithContentDescription("Включить звук клипа").assertIsDisplayed()
        ui.onRoot().performTouchInput { swipeDown() }
        ui.waitForIdle()
        awaitNode(hasText("@first"))
        assertEquals(emptyList<String>(),changes.toList())
    }
}
