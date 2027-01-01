package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.ui.platform.testTag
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

    @Test fun swipeBetweenPanelsKeepsTheSelectedAnimationAndClosesFromHeader() {
        var lyrics by mutableStateOf(false)
        var closed by mutableStateOf(0)
        lateinit var session: MusicSession
        ui.setContent {
            val context=LocalContext.current
            session=remember { MusicSession.get(context) }
            val api=remember { SocialnetApi(context,"swipe-fixture") }
            val song=remember { JSONObject().put("title","Test").put("id","1") }
            MaterialTheme {
                PlaybackSheet(api,session,song,Color.Black,lyrics=lyrics,select={lyrics=it},
                    savePlaylist={},dismiss={closed++},loadLyrics={_,_->JSONObject().put("text","Sample").put("can_edit",false)})
            }
        }
        val tabs=ui.onNodeWithText("Очередь")
        tabs.performTouchInput { swipeLeft() }
        ui.waitForIdle()
        ui.runOnIdle { assertEquals(true,lyrics) }
        ui.onNodeWithText("Sample").assertIsDisplayed()
        for((style,name) in playerStyleNames){
            ui.onNodeWithText("Стиль").performClick()
            ui.onNodeWithText(name).performScrollTo().performClick()
            ui.runOnIdle { assertEquals(style, session.animationStyle) }
            ui.onNodeWithText("Sample").assertIsDisplayed()
            ui.onNode(SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.StateDescription,name)).assertIsDisplayed()
        }
        // The first 24 dp belong to the system. Lyrics start at 20 dp.
        val sample = ui.onNodeWithText("Sample")
        sample.performTouchInput { swipeRight() }
        ui.runOnIdle { assertEquals(true, lyrics) }
        sample.performTouchInput { swipe(center.copy(x = width * .2f), center.copy(x = width * .85f)) }
        ui.runOnIdle { assertEquals(false,lyrics) }
        tabs.performTouchInput { swipe(center,center.copy(y=center.y+300f)) }
        ui.runOnIdle { assertEquals(1,closed);session.changeAnimationStyle("wave") }
    }

    @Test fun pullDismissesOnlyWhenStartingAtTheTop() {
        var closed=0
        ui.setContent {
            val state=rememberLazyListState(2)
            Box(Modifier.fillMaxSize().playerPullDown { closed++ }) {
                LazyColumn(Modifier.fillMaxSize().testTag("playlist"),state=state) {
                    items(30) { Spacer(Modifier.fillMaxWidth().height(64.dp)) }
                }
            }
        }
        val list=ui.onNodeWithTag("playlist")
        // Exercise the list itself, outside the system gesture inset.
        list.performTouchInput { swipe(center.copy(y = height * .2f), center.copy(y = height * .9f)) }
        ui.runOnIdle { assertEquals(0,closed) }
        list.performTouchInput { swipe(center.copy(y = height * .2f), center.copy(y = height * .9f)) }
        ui.runOnIdle { assertEquals(1,closed) }
    }

    @Test fun equalizerShowsCurrentCurveWithoutPlayingAudio() {
        ui.setContent {
            val context=LocalContext.current
            val session=remember { MusicSession.get(context) }
            MaterialTheme {
                Column(Modifier.fillMaxSize()) { MusicEqualizerControls(session) }
            }
        }
        ui.onNodeWithText("Бас").assertIsDisplayed()
        ui.onNodeWithText("Высокие").assertIsDisplayed()
        ui.onNodeWithContentDescription("Эквалайзер").assertIsDisplayed()
    }
}
