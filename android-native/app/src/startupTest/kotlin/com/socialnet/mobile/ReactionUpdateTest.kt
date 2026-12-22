package com.socialnet.mobile

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35],qualifiers="ru-rRU-w360dp-h800dp-xxhdpi")
class ReactionUpdateTest {
    @get:Rule val ui=createComposeRule()

    @Test fun quickAndExpandedReactionOnSelectedMessage() {
        val state=ChatReactionState(9)
        var mid by mutableLongStateOf(7L)
        val sent=mutableListOf<Pair<Long,String>>()
        state.choose={id,emoji->sent.add(id to emoji)}
        state.palette=supportedReactions(chatReactions.toSet())
        state.rows=mapOf(7L to emptyList(),8L to emptyList())
        ui.setContent { MaterialTheme { ReactionPicker(state,mid) } }
        ui.onNodeWithTag("reaction-🔥").performClick()
        ui.onNodeWithTag("reaction-more").performClick()
        ui.onNodeWithTag("reaction-grid").performScrollToIndex(59)
        ui.onNodeWithTag("reaction-🤦").performClick()
        ui.runOnIdle { mid=8L }
        ui.onNodeWithTag("reaction-grid").assertDoesNotExist()
        ui.onNodeWithTag("reaction-👍").performClick()
        ui.runOnIdle {
            assertEquals(listOf(7L to "🔥",7L to "🤦",8L to "👍"),sent)
            state.writing=true
        }
        ui.onNodeWithTag("reaction-🔥").assertIsNotEnabled()
    }

    @Test fun capabilitiesDoNotAssumeUpgradedServer() {
        assertEquals(legacyReactions,supportedReactions(emptySet()))
        assertEquals(7,supportedReactions(legacyReactions.toSet()).size)
        val all=supportedReactions(chatReactions.toSet()+"unknown")
        assertEquals(72,all.distinct().size)
        assertEquals(chatReactions,all)
        assertEquals(quickReactions,all.take(5))
    }

    @Test fun optionalUpdateAndInstallStages() {
        var stage by mutableIntStateOf(0)
        ui.setContent { MaterialTheme {
            if(stage==0) VersionDialog("1.2","Test",false,{stage=-1},{stage=1})
            else UpdateProgress(false,stage==1 || stage==4,stage>=3,.43f,
                if(stage==2)"Скачивание отменено" else "",false,{stage=2},{stage=-1},{stage=3},{stage=4})
        } }
        ui.onNodeWithText("Не сейчас").assertExists()
        ui.onNodeWithText("Обновить").performClick()
        ui.onNodeWithText("Обновление скачивается").assertExists()
        ui.onNodeWithText("43 %").assertExists()
        ui.onNodeWithText("Отменить").performClick()
        ui.onNodeWithText("Скачивание отменено").assertExists()
        ui.onNodeWithText("Повторить").performClick()
        ui.onNodeWithText("Обновление SocialNet загружено").assertExists()
        ui.onNodeWithText("Установить").performClick()
        ui.onNodeWithText("Подготовка к установке").assertExists()
        ui.onNodeWithText("Позже").assertDoesNotExist()
    }

    @Test fun mandatoryCannotBeDismissed() {
        var started by mutableStateOf(false)
        ui.setContent { MaterialTheme {
            if(!started) VersionDialog("2","Test",true,{error("dismissed")},{started=true})
            else UpdateProgress(true,false,false,null,"Ошибка сети",false,{},{error("dismissed")},{},{})
        } }
        ui.onNodeWithText("Не сейчас").assertDoesNotExist()
        ui.onNodeWithText("Обновить").performClick()
        ui.onNodeWithText("Позже").assertDoesNotExist()
        ui.onNodeWithText("Повторить").assertExists()
    }
}
