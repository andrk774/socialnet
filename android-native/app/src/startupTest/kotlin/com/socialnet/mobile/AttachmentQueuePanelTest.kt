package com.socialnet.mobile

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(shadows=[InitProviderShadow::class],sdk=[34])
class AttachmentQueuePanelTest {
    @Test fun twentyUploadsPreserveServerAcksAndOneFailureAcrossRestart() {
        val uploads=(0 until 20).map { index -> JSONObject().put("id","$index").put("name","$index.txt").put("file_size",10).apply {
            if(index<7)put("attachment",JSONObject().put("id","server-$index").put("kind","document"))
            if(index==7)put("transfer_state","failed").put("transfer_error","Нет сети")
            if(index==8)put("transfer_state","uploading")
        } }
        val op=JSONObject().put("uploads",JSONArray(uploads))
        val rows=pendingAttachments(JSONObject(op.toString()))
        assertEquals((0 until 20).map{it.toString()},rows.map{it.id})
        assertEquals(7,rows.count{it.state=="uploaded"})
        assertEquals(listOf("7"),rows.filter{it.state=="failed"}.map{it.id})
        assertEquals("queued",rows[8].state)
        // Retry uses the same upload objects and skips existing server attachment IDs.
        assertEquals((7 until 20).map{it.toString()},draftUploads(op).filter{!it.has("attachment")}.map{it.getString("id")})
    }
    @Test fun videoJobSurvivesReopenAndOldWorkerCannotOverwriteNewGeneration() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val id="504c2af5-25fa-40d0-8c35-f93611ea5227"
        val video=JSONObject().put("id",id).put("mp4_url","/video/$id/720p.mp4")
        val first=VideoDownloadQueue(context,1001)
        val old=first.prepare(video)
        first.update(id,old){it.put("state","running").put("progress",25)}
        val reopened=VideoDownloadQueue(context,1001)
        assertEquals(25,reopened.read(id)!!.getInt("progress"))
        assertNull(VideoDownloadQueue(context,1002).read(id))
        val current=reopened.prepare(video)
        assertFalse(first.update(id,old){it.put("state","completed")})
        assertEquals(current,reopened.read(id)!!.getString("token"))
        reopened.update(id,current){it.put("state","cancelled")}
        assertThrows(IllegalStateException::class.java){reopened.check(id,current)}
    }
}
