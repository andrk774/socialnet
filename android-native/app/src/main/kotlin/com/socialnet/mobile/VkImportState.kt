package com.socialnet.mobile

import java.io.File
import java.util.UUID

// Each selection is copied to its own immutable temporary file.
internal data class VkUpload(val account:String, val file:File, val title:String, val artist:String)

internal class VkImportReceipt {
 private var completed:Pair<VkUpload,String>?=null

 // A lost response can be retried with file:auto. Reuse only a confirmed response
 // for the same open selection (e.g. if uploading its cover failed).
 suspend fun resolve(upload:VkUpload, send:suspend ()->String):String {
  completed?.takeIf{it.first==upload}?.let{return it.second}
  val id=send()
  require(runCatching{UUID.fromString(id).toString().equals(id,ignoreCase=true)}.getOrDefault(false)){
   "Сервер не подтвердил перенос. Повторите отправку."
  }
  completed=upload to id
  return id
 }
}

internal fun vkTransferText(entries:List<MusicTransferEntry>):String {
 val text=entries.joinToString("\n"){ "${it.artist} — ${it.title}" }
 // Keep the list editable, but never silently reinterpret an artist as part of a title.
 require(entries.all{!it.artist.contains(Regex("\\s+[—–-]\\s+")) && !it.artist.contains('\n') && !it.title.contains('\n')}){
  "Проверьте разделители в именах исполнителей. Можно перенести треки по одному."
 }
 parseTransferList(text)
 return text
}
