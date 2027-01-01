package com.socialnet.mobile

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class PostComposerPayloadTest {
    @Test fun carouselOrderSurvivesPartialUploadsAndRestore() {
        val photos = (1..13).map { "content://photo/$it" }
        val draft = PersonalPostDraft(text = "Обзор", audience = PostAudience.Friends,
            file = "content://doc", fileName = "план.pdf",
            songs = listOf(DraftMedia("track", "Название")),
            videos = listOf(DraftMedia("video", "Видео")), question = "Когда?",
            options = listOf("Сегодня", "Завтра"), multiple = true, scheduled = 1_900_000_000_000,
            uploaded = mapOf(photos[0] to "first"), source = "Автор · тест")
            .addPhotos(photos.take(2)).addPhotos(photos.toList()).movePhoto(0, 9)
        val restored = PersonalPostDraft.parse(draft.serialize())
        assertEquals(draft, restored)
        assertEquals(10, restored.photos.size)
        assertEquals(photos[1], restored.photos.first())
        assertEquals("first", restored.uploaded[restored.photos.last()])
        assertTrue(runCatching { restored.payload() }.isFailure)
        val ids = restored.photos.dropLast(1).associateWith { it.substringAfterLast('/') }
        val payload = restored.copy(uploaded = restored.uploaded + ids + (restored.file to "doc")).payload()
        assertEquals("first", payload.getJSONArray("photo_ids").getString(9))
        assertEquals("track", payload.getJSONArray("track_ids").getString(0))
        assertEquals("video", payload.getJSONArray("video_ids").getString(0))
        assertEquals("doc", payload.getJSONArray("document_ids").getString(0))
        assertEquals("friends", payload.getString("audience"))
        assertEquals("Обзор\n\nАвтор · тест", payload.getString("text"))
        assertTrue(payload.getJSONObject("poll").getBoolean("multiple"))
        assertEquals(restored.scheduled, java.time.Instant.parse(payload.getString("publish_at")).toEpochMilli())
    }

    @Test fun pollAndScheduleLimits() {
        val poll = PersonalPostDraft(question = "День?", options = listOf("Пн", "Вт"))
        assertTrue(poll.pollValid())
        assertFalse(poll.copy(options = listOf("Пн", " пН ")).pollValid())
        assertFalse(poll.copy(options = listOf("Пн")).pollValid())
        assertFalse(poll.payload().has("publish_at"))
        assertFalse(poll.copy(scheduled = 30_099L).scheduledValid(100L))
        assertTrue(poll.copy(scheduled = 30_100L).scheduledValid(100L))
        assertFalse(poll.copy(scheduled = 31_536_000_101L).scheduledValid(100L))
        assertTrue(PersonalPostDraft.parse(PersonalPostDraft().serialize()).empty)
    }

    @Test fun levelsAreExclusiveAndLeaveMutedAccountsAndWordsIntact() {
        val prefs = JSONObject("""{"hidden_words":["test"],"hidden_authors":[42],"topics":["Кино"],"reduced_topics":["спорт"],"hidden_topics":["игры"]}""")
        val levels = readTopicLevels(prefs)
        assertEquals("кино", feedTopic("#Кино"))
        assertNull(feedTopic("bad tag"))
        assertEquals(TopicLevel.MORE, levels["кино"])
        assertEquals(TopicLevel.LESS, levels["спорт"])
        assertEquals(TopicLevel.HIDE, levels["игры"])
        val changed = changeFeedTopics(prefs, levels + ("кино" to TopicLevel.LESS))
        assertEquals(0, changed.getJSONArray("topics").length())
        assertEquals(2, changed.getJSONArray("reduced_topics").length())
        assertEquals("test", changed.getJSONArray("hidden_words").getString(0))
        assertEquals(42, changed.getJSONArray("hidden_authors").getInt(0))
        assertFalse(changeFeedTopics(JSONObject(), levels).has("reduced_topics"))
    }

    @Test fun readingTabsBuildDistinctQueries() {
        assertEquals("/articles/mine", readingPath("articles", true, "draft"))
        assertEquals("/fundraisers", readingPath("fundraisers", false, "forest"))
        assertEquals("/hashtags/lesson/posts?limit=30", readingPath("workshops", false, "#Lesson"))
        assertNull(readingPath("workshops", false, "#/bad"))
        assertEquals("/search?type=posts&limit=50&q=a%26b", readingPath("workshops", false, "a&b"))
        assertEquals("link (https://example.org/)", readingSpans(org.json.JSONArray(
            """[{"text":"link","t":"a","href":"https://example.org/"}]""")))
    }
}
