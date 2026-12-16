package com.socialnet.mobile

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import okio.Buffer
import org.junit.Assert.*
import org.junit.Test

class UploadRoutingTest {
    @Test fun genericOrMissingTypesUseTheFinalPhotoExtension() {
        for (provided in listOf(null, "", "*/*", "APPLICATION/OCTET-STREAM", "image/*")) {
            for (name in listOf("кадр.JpG", "IMG.2026.JPEG", "photo.PNG")) {
                val kind = attachmentKind(provided, name)
                assertEquals("/media", kind.route)
                assertEquals("photo", kind.kind)
                assertEquals(10L * 1024 * 1024, kind.maxBytes)
                assertEquals(if (name.endsWith(".PNG")) "image/png" else "image/jpeg", kind.mime)
            }
        }
        assertEquals("image/jpeg", attachmentKind("Image/JPG; charset=UTF-8", "attachment").mime)
        assertEquals("/media", attachmentKind("image/PNG", "attachment").route)
    }

    @Test fun filePickerKeepsAnimatedGifsAndDocumentsIntact() {
        assertEquals("/documents", attachmentKind("image/gif", "лиса.GIF").route)
        assertEquals("/documents", attachmentKind(null, "photo.png.pdf").route)
        assertEquals("/documents", attachmentKind("application/pdf", "paper.pdf").route)
        assertEquals("/voice", attachmentKind("audio/mp4", "note.m4a").route)
        assertEquals(5L * 1024 * 1024, attachmentKind("audio/mp4", "note.m4a").maxBytes)
    }

    @Test fun photoPrivacyIsExplicitInTheMultipartRequest() {
        fun form(name: String, purpose: String): String {
            val kind = attachmentKind("application/octet-stream", name)
            val body = attachmentForm(kind.route, name, "payload".toRequestBody(kind.mime.toMediaType()), purpose)
            return Buffer().apply { body.writeTo(this) }.readUtf8()
        }
        val privateImage = form("sample.PNG", "message")
        assertTrue(privateImage.contains("Content-Type: image/png"))
        assertTrue(privateImage.contains("name=\"purpose\""))
        assertTrue(privateImage.contains("\r\n\r\nmessage\r\n"))
        assertFalse(privateImage.contains("\r\n\r\nphoto\r\n"))
        assertTrue(form("sample.JPEG", "photo").contains("\r\n\r\nphoto\r\n"))
        assertFalse(form("sample.pdf", "message").contains("name=\"purpose\""))
    }

    @Test fun uploadFailuresExplainTheCorrectMediaConstraints() {
        assertTrue(uploadError("/media", 413)!!.contains("10 МБ"))
        assertTrue(uploadError("/media", 415)!!.contains("JPEG"))
        assertTrue(uploadError("/media", 422)!!.contains("8000"))
        assertTrue(uploadError("/documents", 415)!!.contains("документа"))
        assertTrue(uploadError("/voice", 413)!!.contains("5 МБ"))
        assertTrue(uploadError("/video-messages", 413)!!.contains("50 МБ"))
        assertNull(uploadError("/media", 401))
        assertNull(uploadError("/auth/register", 422))
    }
}
