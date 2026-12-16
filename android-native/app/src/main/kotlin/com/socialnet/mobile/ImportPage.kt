package com.socialnet.mobile

// Errors from an embedded image, frame or player are not navigation failures.
// Never rely on onPageFinished alone: it also runs for WebView error pages.
internal data class ImportPage(
 val url:String="",
 val loading:Boolean=false,
 val error:String="",
 val finished:Boolean=false,
 val resourceRejected:Boolean=false,
){
 val music get()=VkImportPolicy.page(url)
 val ready get()=music && finished && !loading && error.isBlank()
 fun start(next:String)=ImportPage(url=next,loading=true)
 fun fail(message:String)=copy(loading=false,finished=false,error=message)
 fun finish(loaded:String):ImportPage {
  if(!sameDocument(loaded))return this
  return copy(loading=false,finished=error.isBlank())
 }
 private fun sameDocument(other:String)=url.isNotEmpty() && url.substringBefore('#')==other.substringBefore('#')
 fun certificateFailed(request:String?):ImportPage {
  // WebView does not provide isForMainFrame in the SSL callback. For redirects
  // onReceivedError also reports failure of the main frame, including TLS.
  if(request.isNullOrBlank()||sameDocument(request))return fail(TLS_ERROR)
  return copy(resourceRejected=true)
 }
 companion object{
  const val TLS_ERROR="Не удалось проверить защищённое соединение со страницей. Проверьте дату и сеть на телефоне и обновите страницу."
 }
}
