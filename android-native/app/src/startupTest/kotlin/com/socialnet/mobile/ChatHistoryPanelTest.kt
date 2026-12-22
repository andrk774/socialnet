package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[35])
class ChatHistoryPanelTest {
    @Test fun switchingConversationOrAccountHidesUnsentMessages() {
        val state=JSONObject("""{"user":{"id":5},"queue":[
            {"conversation":1,"id":"a","body":"Черновик","status":"pending"},
            {"conversation":2,"id":"b","body":"","name":"Документ","status":"failed","error":"Нет сети"}]}""")
        assertEquals(listOf(Pending("a","Черновик","pending")),pendingForChat(state,5,1))
        assertEquals(listOf(Pending("b","Документ","failed","Нет сети")),pendingForChat(state,5,2))
        assertTrue(pendingForChat(state,6,1).isEmpty())
        assertTrue(pendingForChat(state,5,null).isEmpty())
    }

    @Test fun historyRequiresAnActualPageForTheOpenConversation() {
        val msg=JSONObject().put("id",7).put("conversation_id",2).put("body","Привет").put("sender_id",5)
        val page=JSONObject().put("items",JSONArray().put(msg))
        assertTrue(chatPageLines(page,5,2).single().mine)
        assertFalse(chatPageLines(page,6,2).single().mine)
        assertThrows(IllegalArgumentException::class.java){chatPageLines(page,5,3)}
        assertThrows(IllegalArgumentException::class.java){chatPageLines(JSONObject(),5,2)}
        assertEquals(emptyList<Line>(),chatPageLines(JSONObject().put("items",JSONArray()),5,2))
    }

    @Test fun privateAndDeletedRowsDoNotExposeTextInPreviewOrHistory() {
        val message=JSONObject().put("id",7).put("body","Привет")
        assertEquals("Привет",chatPreview(message))
        message.put("encrypted",true)
        assertEquals("Зашифрованное сообщение",chatPreview(message))
        assertTrue(parseChatLine(message,5).body.isEmpty())
        message.put("deleted_at","2026-12-17")
        assertEquals("Сообщение удалено",chatPreview(message))
        assertTrue(parseChatLine(message,5).body.isEmpty())
    }
}
