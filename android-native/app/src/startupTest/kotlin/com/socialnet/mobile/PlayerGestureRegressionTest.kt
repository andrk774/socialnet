package com.socialnet.mobile

import android.content.Context
import android.view.accessibility.AccessibilityManager
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[34],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class PlayerGestureRegressionTest {
    @get:Rule val ui=createComposeRule()

    @Test fun edgeSwipeStaysWithSystemButCenterSwipeChangesPanel() {
        var selected=false
        ui.setContent { Box(Modifier.size(300.dp,400.dp).playerTabsSwipe(false){selected=it}.testTag("panel")) }
        val panel=ui.onNodeWithTag("panel")
        panel.performTouchInput { swipe(Offset(width-2f,height/2f),Offset(2f,height/2f)) }
        ui.runOnIdle { assertFalse(selected) }
        panel.performTouchInput { swipe(Offset(width*.75f,height/2f),Offset(width*.2f,height/2f)) }
        ui.runOnIdle { assertTrue(selected) }
    }

    @Test fun childScrubberOwnsHorizontalDragAndCancellationDoesNotSwitchPanel() {
        var selected=false
        var value=0f
        ui.setContent {
            MaterialTheme {
                Box(Modifier.size(300.dp,400.dp).playerTabsSwipe(false){selected=it}.testTag("panel")) {
                    Slider(value=value,onValueChange={value=it},modifier=Modifier.padding(top=100.dp).testTag("seek"))
                }
            }
        }
        ui.onNodeWithTag("seek").performTouchInput { swipe(center,centerRight) }
        ui.runOnIdle { assertFalse(selected);assertTrue(value>.5f) }
        ui.onNodeWithTag("panel").performTouchInput { down(center);moveTo(centerLeft);cancel() }
        ui.runOnIdle { assertFalse(selected) }
    }

    @Test fun talkBackKeepsButtonAndSliderSemanticsAtLargeFont() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val manager=context.getSystemService(AccessibilityManager::class.java)
        shadowOf(manager).setTouchExplorationEnabled(true)
        var selected=false;var seek=-1;var play=0
        ui.setContent {
            CompositionLocalProvider(LocalDensity provides Density(1f,2f)) {
                MaterialTheme {
                    Box(Modifier.size(320.dp,400.dp).playerTabsSwipe(false){selected=it}.testTag("panel")) {
                        VideoPlayerChrome(false,true,false,1000,60000,false,onToggle={play++},onMute={},onSeek={seek=it},onExpand={})
                    }
                }
            }
        }
        ui.onNodeWithTag("panel").performTouchInput { swipeLeft() }
        ui.runOnIdle { assertFalse(selected) }
        ui.onNodeWithContentDescription("Пуск / пауза видео").assertIsDisplayed().performClick()
        ui.onNodeWithContentDescription("Позиция видео").assertIsDisplayed().performSemanticsAction(SemanticsActions.SetProgress){it(30000f)}
        ui.runOnIdle { assertEquals(1,play);assertEquals(30000,seek) }
    }

    @Test fun scrollingListDoesNotDismissUntilPulledFromTop() {
        var closed=0
        ui.setContent {
            val state=rememberLazyListState(initialFirstVisibleItemIndex=3)
            LazyColumn(state=state,modifier=Modifier.size(300.dp,400.dp).playerPullDown{closed++}.testTag("list")) {
                items(40){Text("Item $it",Modifier.height(48.dp))}
            }
        }
        val list=ui.onNodeWithTag("list")
        list.performTouchInput { swipe(Offset(width/2f,height*.2f),Offset(width/2f,height*.9f)) }
        ui.runOnIdle { assertEquals(0,closed) }
        list.performTouchInput { swipe(Offset(width/2f,height*.2f),Offset(width/2f,height*.9f)) }
        ui.runOnIdle { assertEquals(1,closed) }
    }
}
