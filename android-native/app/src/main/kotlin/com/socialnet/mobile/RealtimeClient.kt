package com.socialnet.mobile

import kotlinx.coroutines.*
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import okhttp3.*
import org.json.JSONObject

// Adapted from Mango RealtimeClient: one lifecycle-owned socket, jittered retries,
// catch-up after every connection. socialnet uses one-time tickets, not Mango auth frames.
class RealtimeClient(private val api:SocialnetApi) {
 val connected=MutableStateFlow(false)
 suspend fun run(onCall:()->Unit={},onChange:suspend ()->Unit)=coroutineScope {
  val changes=Channel<Unit>(Channel.CONFLATED)
  val consumer=launch{for(signal in changes)onChange()}
  var attempt=0
  try {
   while(isActive && api.hasSession()){
    var socket:WebSocket?=null
    try {
     val ticket=api.request("/ws/ticket",JSONObject()).getString("ticket")
     val done=CompletableDeferred<Unit>()
     val url=BuildConfig.SERVER_URL.replaceFirst("http","ws")+"api/v1/ws?ticket="+ticket
     val connectionKey=api.connectionKey()
     socket=api.networkClient().newWebSocket(Request.Builder().url(url).build(),object:WebSocketListener(){
      override fun onOpen(ws:WebSocket,response:Response){connected.value=true;changes.trySend(Unit);onCall()}
      override fun onMessage(ws:WebSocket,text:String){
       val type=runCatching{JSONObject(text).optString("type")}.getOrDefault("")
       if(type=="call")onCall()
       if(type in setOf("message","message_reaction","message_updated","message_deleted","read","delivered","notification","conversation","message_edit","message_delete"))changes.trySend(Unit)
      }
      override fun onClosing(ws:WebSocket,code:Int,reason:String){ws.close(1000,null);done.complete(Unit)}
      override fun onClosed(ws:WebSocket,code:Int,reason:String){done.complete(Unit)}
      override fun onFailure(ws:WebSocket,t:Throwable,response:Response?){done.complete(Unit)}
     })
     while(!done.isCompleted && api.connectionKey()==connectionKey){delay(500)}
     if(connected.value)attempt=0
    }catch(e:CancellationException){throw e}
     catch(e:Exception){if(e is ApiFailure && e.status==401)break}
    finally{connected.value=false;socket?.cancel()}
    delay(RetryPolicy.Default.delayMillis(attempt.coerceAtMost(10)));attempt++
   }
  }finally{connected.value=false;consumer.cancel();changes.close()}
 }
}
