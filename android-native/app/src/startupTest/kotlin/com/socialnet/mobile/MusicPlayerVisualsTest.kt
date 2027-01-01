package com.socialnet.mobile

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.snapshots.Snapshot
import androidx.compose.material3.IconButton
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35], qualifiers = "ru-rRU-w360dp-h800dp-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class MusicPlayerVisualsTest {
    @get:Rule val ui = createAndroidComposeRule<ComponentActivity>()

    private fun frame(): Bitmap = ui.runOnIdle {
        val view = ui.activity.findViewById<View>(android.R.id.content)
        Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }
    }

    @Test fun backgroundMovesWhilePlayingThenFreezesOnPause() {
        ui.mainClock.autoAdvance = false
        val playing = mutableStateOf(true)
        ui.setContent {
            Box(Modifier.fillMaxSize().then(musicBackdrop(Color(0xFF613260), playing.value)))
        }
        ui.mainClock.advanceTimeBy(100)
        val start = frame()
        ui.mainClock.advanceTimeBy(1_600)
        assertFalse(start.sameAs(frame()))
        ui.runOnIdle { playing.value = false }
        ui.mainClock.advanceTimeBy(100)
        val paused = frame()
        ui.mainClock.advanceTimeBy(1_600)
        assertTrue(paused.sameAs(frame()))
    }

    @Test fun singleAccessibleActionDuringPlayPauseTransition() {
        val playing = mutableStateOf(false)
        ui.setContent {
            IconButton(onClick = { playing.value = !playing.value }) {
                PlaybackGlyph(playing.value, true, Color.White, Modifier.size(40.dp))
            }
        }
        val play = ui.activity.getString(R.string.player_play)
        val pause = ui.activity.getString(R.string.player_pause)
        ui.onNodeWithContentDescription(play).assertIsDisplayed()
        ui.mainClock.autoAdvance = false
        try {
            ui.onNodeWithContentDescription(play).performClick()
            // Publish the click before advancing the paused animation clock.
            ui.runOnIdle {
                assertTrue(playing.value)
                Snapshot.sendApplyNotifications()
            }
            ui.mainClock.advanceTimeByFrame()
            ui.waitForIdle()
            ui.mainClock.advanceTimeBy(80)
            ui.onNodeWithContentDescription(pause).assertIsDisplayed().assertHasClickAction()
            ui.onNodeWithContentDescription(play).assertDoesNotExist()
        } finally {
            ui.mainClock.autoAdvance = true
        }
        ui.onNodeWithContentDescription(pause).assertIsDisplayed()
    }
}
