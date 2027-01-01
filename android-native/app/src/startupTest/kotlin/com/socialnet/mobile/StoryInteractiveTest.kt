package com.socialnet.mobile

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows = [InitProviderShadow::class], sdk = [35])
class StoryInteractiveTest {
    private val song = DraftMedia("7763ab89-9252-4f13-a47f-2738d2608cad", "Трек")
    private val options = listOf(" Север ", "Юг")

    @Test fun photoAndVideoAcceptPollsButOnlyPhotosAcceptMusic() {
        val photo = storyFields(" Куда? ", options, song, video = false)
        assertEquals("Куда?", photo.getString("caption"))
        assertEquals(song.id, photo.getString("music_id"))
        assertEquals("Север", photo.getJSONArray("options").getString(0))
        val video = storyFields("Куда?", options, song, video = true)
        assertEquals(2, video.getJSONArray("options").length())
        assertFalse(video.has("music_id"))
        val empty = storyFields("", null, null, video = false)
        assertFalse(empty.has("music_id"))
        assertFalse(empty.has("options"))
    }

    @Test fun pollsRejectMissingQuestionDuplicateBlankAndOutOfRangeAnswersBeforeUpload() {
        fun reject(question: String, answers: List<String>) {
            assertThrows(IllegalArgumentException::class.java) { storyFields(question, answers, null, false) }
        }
        reject("  ", options)
        reject("Куда?", listOf("Север", " сЕвЕр "))
        reject("Куда?", listOf("Север", " "))
        reject("Куда?", listOf("Север"))
        reject("Куда?", List(6) { it.toString() })
        reject("Куда?", listOf("Север", "🌊".repeat(61)))
        assertEquals(2, storyFields("Куда?", listOf("Север", "🌊".repeat(60)), null, false)
            .getJSONArray("options").length())
    }

    @Test fun oneBasedChoiceCanChangeButOwnerAndRepeatVotesAreBlocked() {
        val result = JSONObject().put("choice", 2).put("tallies", JSONArray(listOf(2, 8, 4)))
        val ballot = storyBallot(result, 3)
        assertTrue(ballot.canVote(false, 1))
        assertTrue(ballot.canVote(false, 3))
        assertFalse(ballot.canVote(true, 1))
        assertFalse(ballot.canVote(false, 0))
        assertFalse(ballot.canVote(false, 2))
        assertFalse(ballot.canVote(false, 4))
        assertEquals(14L, ballot.counts.sum())
        assertEquals(0, storyBallot(JSONObject(), 3).choice)
    }

    @Test fun storyPlaybackIsScopedToTheMatchingCatalogTrack() {
        val track = JSONObject().put("id", song.id)
        val path = "/audio/${song.id}.mp3"
        assertEquals(path, storyTrackPath(track.put("url", path)))
        listOf("https://example.invalid$path", "/audio/other.mp3", "$path?redirect=1", "/video/${song.id}.mp3")
            .forEach { assertNull(storyTrackPath(track.put("url", it))) }
        assertNull(storyTrackPath(track.put("id", "../song").put("url", "/audio/../song.mp3")))
    }
}
