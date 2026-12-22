package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.graphics.Color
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
@Config(shadows=[InitProviderShadow::class],sdk=[35],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class PlayerPanelTest {
    @get:Rule val ui=createComposeRule()

    @Test fun lyricsFollowTrackAndNeverLeaveEmptyPanel() {
        var id by mutableStateOf("1")
        ui.setContent {
            val ctx=LocalContext.current
            val api=remember { SocialnetApi(ctx,"panel-fixture") }
            val session=remember { MusicSession.get(ctx) }
            val track=remember(id) { JSONObject().put("id",id).put("title","Test") }
            MaterialTheme {
                PlaybackSheet(api,session,track,Color.DarkGray,lyrics=true,select={},savePlaylist={},dismiss={},
                    loadLyrics={ path,_ ->
                        val result=JSONObject().put("text","").put("can_edit",false)
                        when {
                            path.contains("/1/") -> result.put("text","Первая строка")
                            path.contains("/2/") -> result.put("cues",JSONArray().put(JSONObject().put("ms",0).put("line","Вторая строка")))
                            else -> result.put("lookup_status","not_found")
                        }
                    })
            }
        }
        ui.onNodeWithText("Первая строка").assertIsDisplayed()
        ui.runOnIdle { id="2" }
        ui.onNodeWithText("Вторая строка").assertIsDisplayed()
        ui.onNodeWithText("Первая строка").assertDoesNotExist()
        ui.runOnIdle { id="3" }
        ui.onNodeWithText("Текст песни не найден.").assertIsDisplayed()
    }

    @Test fun onlyPausedMiniPlayerReplacesNextWithClose() {
        var playing by mutableStateOf(true)
        var mini by mutableStateOf(true)
        var loading by mutableStateOf(false)
        var closed=0
        var next=0
        ui.setContent {
            MaterialTheme { MiniPlayerAction(mini,playing,loading,{next++},{closed++}) }
        }
        val close=ui.onNodeWithContentDescription("Закрыть плеер")
        val skip=ui.onNodeWithContentDescription("Следующий трек")
        close.assertDoesNotExist()
        skip.assertIsDisplayed().performClick()
        ui.runOnIdle { playing=false; loading=true }
        skip.assertIsNotEnabled()
        close.assertDoesNotExist()
        ui.runOnIdle { loading=false }
        skip.assertDoesNotExist()
        close.assertIsDisplayed().performClick()
        ui.runOnIdle { assertEquals(1,closed); assertEquals(1,next); mini=false }
        close.assertDoesNotExist()
        skip.assertIsDisplayed().assertIsEnabled()
    }

    @Test fun coverCanBeOpenedAndClosedRepeatedlyWithAPreview() {
        var expanded by mutableStateOf(false)
        ui.setContent {
            val ctx=LocalContext.current
            val api=remember { SocialnetApi(ctx,"cover-fixture") }
            val track=remember { JSONObject().put("title","Preview") }
            val image=remember { android.graphics.Bitmap.createBitmap(8,8,android.graphics.Bitmap.Config.ARGB_8888) }
            MaterialTheme {
                if(expanded) LargeMusicCover(api,track,Color.DarkGray,image){expanded=false}
                else CoverExpandButton { expanded=true }
            }
        }
        repeat(3) {
            ui.onNodeWithContentDescription("Смотреть обложку").performClick()
            ui.onNodeWithContentDescription("Обложка · Preview").assertIsDisplayed()
            ui.onNodeWithContentDescription("Закрыть обложку").performClick()
        }
    }

    @Test fun narrowPlayerKeepsAllFiveActionsReachable() {
        val taps=mutableListOf<String>()
        ui.setContent {
            MaterialTheme {
                Box(Modifier.width(280.dp)) {
                    PlayerShortcuts(TrackFeedback("Не нравится",false,true){ taps+="less" },
                        false,"",true,true,{taps+="animation"},{taps+="download"},
                        {taps+="playlist"},{taps+="mix"})
                }
            }
        }
        for (description in listOf("Анимация","Скачать","В плейлист","Микс по треку","Не нравится")) {
            ui.onNodeWithContentDescription(description).assertIsDisplayed().performClick()
        }
        ui.runOnIdle { assertEquals(listOf("animation","download","playlist","mix","less"),taps) }
    }

    @Test fun draggingPreviewsTimeAndCommitsOnlyOnRelease() {
        val commits=mutableListOf<Float>()
        val previews=mutableListOf<Float?>()
        ui.setContent {
            PlaybackWave(false, Modifier.fillMaxWidth().height(64.dp),
                onSeek={commits+=it}, onPreview={previews+=it}, hapticSeek=false)
        }
        val wave=ui.onNodeWithContentDescription("Позиция воспроизведения")
        wave.performTouchInput {
            down(centerLeft)
            moveTo(center)
            moveTo(centerRight)
        }
        ui.runOnIdle {
            assertEquals(0,commits.size)
            assertEquals(1f,requireNotNull(previews.last()),.01f)
        }
        wave.performTouchInput { up() }
        ui.runOnIdle {
            assertEquals(1f,commits.single(),.01f)
            assertEquals(null,previews.last())
        }
        wave.performTouchInput { down(center); moveTo(centerLeft); cancel() }
        ui.runOnIdle {
            assertEquals(1,commits.size)
            assertEquals(null,previews.last())
        }
    }
}
