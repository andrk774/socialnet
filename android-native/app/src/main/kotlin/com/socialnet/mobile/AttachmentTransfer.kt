package com.socialnet.mobile

import java.io.*

import okhttp3.MultipartBody
import okhttp3.RequestBody

internal data class AttachmentKind(val route: String, val kind: String, val maxBytes: Long, val mime: String)

private const val MIB = 1024L * 1024
private fun extension(name: String) = name.trim().substringAfterLast('.', "").lowercase()

// Document providers can return null or application/octet-stream for photos.
// This only selects an upload route. The server validates the actual image bytes.
internal fun attachmentMime(raw: String?, name: String): String {
    val type = raw.orEmpty().substringBefore(';').trim().lowercase()
    return when (type) {
        "image/jpg", "image/pjpeg", "image/jpeg" -> "image/jpeg"
        "image/x-png", "image/png" -> "image/png"
        "", "*/*", "image/*", "application/octet-stream", "binary/octet-stream", "application/unknown" ->
            when (extension(name)) {
                "jpg", "jpeg" -> "image/jpeg"
                "png" -> "image/png"
                "gif" -> "image/gif"
                else -> "application/octet-stream"
            }
        else -> type
    }
}

internal fun attachmentKind(mime: String?, name: String): AttachmentKind {
    val type = attachmentMime(mime, name)
    val ext = extension(name)
    return when {
        type == "image/jpeg" || type == "image/png" -> AttachmentKind("/media", "photo", 10 * MIB, type)
        // The file picker preserves animated GIFs in the same way as the website.
        type == "image/gif" && ext != "gif" -> AttachmentKind("/media", "photo", 10 * MIB, type)
        type.startsWith("audio/") || ext in setOf("m4a","aac","ogg","mp3","wav") ->
            AttachmentKind("/voice", "voice", 5 * MIB, type)
        type.startsWith("video/") || ext in setOf("mp4","webm","mov","mkv","m4v") ->
            AttachmentKind("/video-messages", "video", 50 * MIB, type)
        else -> AttachmentKind("/documents", "document", 50 * MIB, type)
    }
}

// A chat upload must never enter the public photo library, even if sending the
// message fails later. Keep streaming and legacy byte-array payloads identical.
internal fun attachmentForm(path: String, name: String, file: RequestBody, purpose: String): MultipartBody =
    MultipartBody.Builder().setType(MultipartBody.FORM)
        .addFormDataPart("file", name, file)
        .apply { if (path == "/media") addFormDataPart("purpose", purpose) }
        .build()

internal fun uploadError(path: String, status: Int): String? = when (path) {
    "/media" -> when (status) {
        413 -> "Фото больше 10 МБ. Уменьшите размер файла и повторите загрузку."
        415 -> "Выберите фотографию в формате JPEG, PNG или GIF."
        422 -> "Не удалось прочитать фото. Проверьте файл или уменьшите изображение до 40 Мп и 8000 пикселей по каждой стороне."
        else -> null
    }
    "/documents" -> when (status) {
        413 -> "Для отправки в чате выберите документ до 50 МБ."
        415 -> "Формат документа не поддерживается или расширение не совпадает с содержимым. Проверьте файл."
        else -> null
    }
    "/voice" -> when (status) {
        413 -> "Голосовое сообщение должно быть не больше 5 МБ."
        415 -> "Выберите аудио в формате OGG, WebM, M4A, MP3 или WAV."
        422 -> "Выберите аудио длительностью от 0,5 секунды до 5 минут."
        else -> null
    }
    "/video-messages" -> when (status) {
        413 -> "Видео в чате должно быть не больше 50 МБ."
        415 -> "Для видео в чате выберите MP4 или WebM."
        422 -> "Выберите видео от 0,5 до 60 секунд и до 4096 пикселей по каждой стороне."
        else -> null
    }
    else -> null
}

// Individually authenticated chunks keep video out of the JSON outbox and bound memory usage.
internal object AttachmentChunks {
 private const val CHUNK=256*1024
 fun store(input:InputStream,output:OutputStream,limit:Long,seal:(ByteArray,Int)->ByteArray):Long {
  val out=DataOutputStream(output);val buffer=ByteArray(CHUNK);var total=0L;var index=0
  while(true){val n=input.read(buffer);if(n<0)break;if(n==0)continue;total+=n
   require(total<=limit){"Файл слишком большой. Максимум ${limit/1024/1024} МБ."}
   val encrypted=seal(buffer.copyOf(n),index++);out.writeInt(encrypted.size);out.write(encrypted)
  }
  require(total>0){"Выбранный файл пуст."};out.flush();return total
 }
 fun restore(input:InputStream,output:OutputStream,size:Long,open:(ByteArray,Int)->ByteArray){
  val stream=DataInputStream(input);var total=0L;var index=0
  while(total<size){val n=stream.readInt();require(n in 1..CHUNK+256){"Повреждено сохранённое вложение."};val encrypted=ByteArray(n);stream.readFully(encrypted)
   val plain=open(encrypted,index++);require(plain.isNotEmpty()&&total+plain.size<=size){"Повреждено сохранённое вложение."};output.write(plain);total+=plain.size
  }
  require(stream.read()==-1){"Повреждено сохранённое вложение."}
 }
}

internal fun mobileOperationError(error:Exception):String = when(error){
 is ApiFailure -> error.message.orEmpty()
 is FileNotFoundException, is SecurityException -> "Не удалось прочитать вложение. Выберите файл заново."
 is java.net.SocketTimeoutException, is InterruptedIOException -> "Передача заняла слишком много времени. Повторите отправку."
 is IOException -> "Не удалось связаться с сервером. Проверьте интернет и VPN."
 is IllegalArgumentException, is IllegalStateException -> error.message ?: "Не удалось подготовить вложение."
 else -> "Не удалось выполнить действие. Попробуйте ещё раз."
}
