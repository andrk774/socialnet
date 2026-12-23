package com.socialnet.mobile

import android.graphics.Bitmap
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import com.socialnet.mobile.theme.MangoTheme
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
class MobileLayoutTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private fun capture(tag: String) {
        val dir = System.getProperty("mango.test.screens") ?: return
        ui.waitForIdle()
        ui.runOnIdle {
            val view = ui.activity.findViewById<android.view.View>(android.R.id.content)
            val bitmap = Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888)
            view.draw(android.graphics.Canvas(bitmap))
            File(dir, "$tag.png").outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            bitmap.recycle()
        }
    }

    @Test fun light() = exercise(false, 1f)
    @Test fun dark() = exercise(true, 1f)
    @Test @Config(qualifiers = "ru-rRU-w320dp-h568dp-port-notnight-xhdpi")
    fun largeText() = exercise(true, 1.45f)
    @Test @Config(qualifiers = "ru-rRU-w700dp-h320dp-land-notnight-xhdpi")
    fun landscape() = exercise(false, 1.25f, true)

    private fun exercise(dark: Boolean, scale: Float, narrowHeight: Boolean = false) {
        val api = SocialnetApi(ui.activity, "layout-test")
        val tag = if (dark) "dark-$scale" else "light-$scale"
        val names = listOf("Анна Орлова", "Дизайн и идеи", "Илья Петров", "Студия звука", "Книжный клуб")
        val previews = listOf("Увидимся вечером!", "Новый макет уже в папке", "Голосовое сообщение", "Сведение готово", "Что читаем в этом месяце?")
        val chats = names.mapIndexed { i, name ->
            Chat(i + 1L, name, previews[i], listOf(125, 2, 0, 0, 1)[i], kind = if (i % 2 == 0) "direct" else "group",
                at = java.time.LocalDate.now().atTime(16 - i, 32).atZone(java.time.ZoneId.systemDefault()).toInstant().toString())
        }
        var screen by mutableIntStateOf(if (narrowHeight) 2 else 0)
        var last = ""
        ui.setContent {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, scale)) {
                MangoTheme(darkTheme = dark) {
                    Surface(Modifier.fillMaxSize()) {
                        when (screen) {
                            0 -> Column {
                                var query by remember { mutableStateOf("") }
                                Text("Чаты", Modifier.padding(16.dp), style = MaterialTheme.typography.headlineMedium)
                                SocialSearch(query, { query = it }, "Поиск чатов", Modifier.fillMaxWidth().padding(horizontal = 16.dp))
                                Spacer(Modifier.height(12.dp))
                                Box(Modifier.padding(horizontal = 16.dp)) { SocialTabs(listOf("Все", "Личные", "Группы", "Непрочитанные"), 0) {} }
                                for (chat in chats) ChatSummary(api, chat, true) { last = chat.title }
                            }
                            1 -> Column(Modifier.padding(horizontal = 12.dp)) {
                                Text("Звонки", Modifier.padding(vertical = 16.dp), style = MaterialTheme.typography.headlineMedium)
                                SocialTabs(listOf("Все", "Пропущенные", "Активные"), 0) {}
                                for ((i, person) in names.withIndex()) {
                                    val call = CallRecord(i + 1L, 20, 10, ChatContact(20, person, "demo", ""),
                                        i % 2 == 0, if (i == 0) "missed" else "ended", chats[i].at)
                                    RecentCall(api, call, 10) { last = if (it) "video" else "audio" }
                                }
                            }
                            else -> CallStage(names.first(), "Входящий видеозвонок", true, false,
                                controls = { IncomingActions({ last = "no" }, { last = "yes" }) }) {
                                SocialAvatar(api, "", names.first(), 108.dp, round = true)
                            }
                        }
                    }
                }
            }
        }
        if (!narrowHeight) {
            capture("chats-$tag")
            if (scale == 1f) {
                val end = ui.onNodeWithText("Непрочитанные").fetchSemanticsNode().boundsInRoot.right
                val width = ui.onRoot().fetchSemanticsNode().boundsInRoot.width
                org.junit.Assert.assertTrue(end <= width - with(ui.density) { 16.dp.toPx() })
            }
            ui.onNodeWithText("99+").assertIsDisplayed()
            ui.onNodeWithText("Поиск чатов").performTextInput("Тест")
            ui.onNodeWithContentDescription("Очистить поиск").performClick()
            ui.onNodeWithContentDescription("Очистить поиск").assertDoesNotExist()
            ui.onNodeWithText(names[0]).performClick()
            assertEquals(names[0], last)
            ui.runOnIdle { screen = 1 }
            capture("history-$tag")
            ui.onNodeWithText("Пропущен").assertIsDisplayed()
            ui.onNodeWithContentDescription("Позвонить · Анна Орлова").assertIsDisplayed().performClick()
            assertEquals("audio", last)
            ui.onNodeWithContentDescription("Видеозвонок · Анна Орлова").assertIsDisplayed().performClick()
            assertEquals("video", last)
            ui.runOnIdle { screen = 2 }
        }
        capture("incoming-$tag")
        ui.onNodeWithContentDescription("Принять").assertIsDisplayed().performClick()
        assertEquals("yes", last)
        ui.onNodeWithContentDescription("Отклонить").assertIsDisplayed().performClick()
        assertEquals("no", last)
    }
}
