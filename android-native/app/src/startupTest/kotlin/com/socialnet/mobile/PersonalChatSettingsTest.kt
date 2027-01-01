package com.socialnet.mobile

import android.app.Notification
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35, 36])
class PersonalChatSettingsTest {
    @Test fun reorderedDraftSurvivesSerializationWithMetadataIntact() {
        val uploads = (1..3).map {
            JSONObject().put("id", "file-$it").put("name", "file-$it.pdf").put("file_size", it * 50)
                .put("attachment", JSONObject().put("id", "server-$it"))
        }
        val draft = JSONObject().put("uploads", JSONArray(uploads)).put("body", "Пометки")
        assertEquals(listOf("file-1", "file-3", "file-2"), moveDraftUpload(draft, "file-3", -1).map { it.id })
        val reopened = JSONObject(draft.toString())
        assertEquals("server-3", draftUploads(reopened)[1].getJSONObject("attachment").getString("id"))
        assertEquals("Пометки", reopened.getString("body"))
        assertThrows(IllegalArgumentException::class.java) { moveDraftUpload(reopened, "file-1", -1) }
        assertThrows(IllegalArgumentException::class.java) { moveDraftUpload(reopened, "missing", 1) }
        assertEquals(listOf("file-1", "file-2", "file-3"), moveDraftUpload(reopened, "file-3", 1).map { it.id })
    }

    @Test fun personalNotificationRulesDoNotLeakToAnotherChatOrAccount() {
        val app = RuntimeEnvironment.getApplication()
        val off = ChatPreferences(ChatWallpaper.MINT, ChatAlerts.OFF, false)
        ConversationNotifications.configure(app, 171, 9, ChatPreferences(), off)
        assertEquals(off, ChatPreferences.read(app, 171, 9))
        assertEquals(ChatPreferences(), ChatPreferences.read(app, 172, 9))
        assertEquals(ChatPreferences(), ChatPreferences.read(app, 171, 10))
        val row = JSONObject().put("id", 42).put("type", "message").put("conversation_id", 9)
        val quiet = notificationDecision(listOf(row.deviceNotification(app, 171)), 41, emptySet())
        assertFalse(quiet.alert)
        assertEquals(42L, quiet.newest)
        assertTrue(notificationDecision(listOf(row.deviceNotification(app, 172)), 41, emptySet()).alert)
    }

    @Test fun silentHiddenPreviewOmitsSenderTitleBodyAndReplyAction() {
        val app = RuntimeEnvironment.getApplication()
        val notification = ConversationNotifications.build(app, 172, 10, 101, "Собеседник", "Текст", title = "Работа",
            group = true, options = ChatPreferences(alerts = ChatAlerts.SILENT, preview = false))
        assertTrue(notification.actions.isNullOrEmpty())
        assertNull(notification.extras.getCharSequence(Notification.EXTRA_CONVERSATION_TITLE))
        val message = androidx.core.app.NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(notification)!!.messages.single()
        assertEquals("Новое сообщение", message.text.toString())
        assertEquals("SocialNet", message.person?.name.toString())
    }
}
