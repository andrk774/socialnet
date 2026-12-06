package com.socialnet.mobile

import android.app.Application
import androidx.compose.runtime.*
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import com.google.android.gms.nearby.Nearby
import com.google.android.gms.nearby.connection.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.security.MessageDigest

data class MeshPeer(val id:String,val name:String,val code:String="")

/** Foreground-only local rooms. The normal server account is never transmitted. */
class MeshModel(app:Application):AndroidViewModel(app) {
 private val nearbyClient=lazy { Nearby.getConnectionsClient(app) }
 private val client by nearbyClient
 var running by mutableStateOf(false);private set
 var busy by mutableStateOf(false);private set
 var error by mutableStateOf("");private set
 var status by mutableStateOf("Не подключено");private set
 var discovered by mutableStateOf(listOf<MeshPeer>());private set
 var confirmations by mutableStateOf(listOf<MeshPeer>());private set
 var neighbors by mutableStateOf(listOf<MeshPeer>());private set
 var messages by mutableStateOf(listOf<MeshMessage>());private set
 private var protocol:MeshProtocol?=null
 private var alias=""
 private var generation=0
 private val approved=mutableSetOf<String>()
 private val approvedNames=mutableMapOf<String,MeshPeer>()
 private var windowStart=0L
 private var received=0
 private var lastSent=0L
 fun permissionDenied(){error="Нужны разрешения на поиск соседних устройств. Вы можете повторить запрос или разрешить доступ в настройках Android."}
 fun start(room:String,password:String,name:String) {
  if(running||busy)return
  if(room.isBlank()||room.length>64||name.isBlank()||name.length>48||password.length !in 12..128){error="Введите имя, комнату и пароль длиной 12–128 символов";return}
  if(GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(getApplication())!=ConnectionResult.SUCCESS){error="Для этой версии офлайн-связи нужны доступные Google Play Services";return}
  val run=++generation;busy=true;error="";status="Подготовка комнаты…"
  viewModelScope.launch {
   try {
    val p=withContext(Dispatchers.Default){val chars=password.toCharArray();try{MeshProtocol(room.trim(),chars)}finally{chars.fill('\u0000')}}
    if(run!=generation)return@launch
    protocol=p;alias=name.trim();messages=emptyList();running=true
    val service="com.socialnet.mesh.v1."+MessageDigest.getInstance("SHA-256").digest(room.trim().toByteArray()).take(12).joinToString(""){"%02x".format(it)}
    val life=lifecycle(run)
    client.startAdvertising(alias,service,life,AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build())
     .addOnSuccessListener{if(run!=generation){if(!running)client.stopAdvertising()}else status="Ищем соседей. Выберите устройство и сравните код."}
     .addOnFailureListener{if(run==generation)fail("Не удалось включить видимость. Проверьте Bluetooth, Wi-Fi и разрешения.")}
    client.startDiscovery(service,object:EndpointDiscoveryCallback(){
     override fun onEndpointFound(id:String,info:DiscoveredEndpointInfo){if(run==generation&&running&&discovered.none{it.id==id}&&discovered.size<32)discovered=discovered+MeshPeer(id,info.endpointName.take(48))}
     override fun onEndpointLost(id:String){if(run==generation)discovered=discovered.filterNot{it.id==id}}
    },DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).build())
     .addOnSuccessListener{if(run!=generation&&!running)client.stopDiscovery()}
     .addOnFailureListener{if(run==generation)fail("Поиск недоступен. Проверьте Bluetooth, Wi-Fi и разрешения.")}
   }catch(_:Exception){if(run==generation)fail("Не удалось открыть офлайн-комнату")}
   finally{if(run==generation)busy=false}
  }
 }
 fun connect(peer:MeshPeer){
  if(!running||neighbors.size+confirmations.size>=8)return
  val run=generation
  client.requestConnection(alias,peer.id,lifecycle(run)).addOnFailureListener{if(run==generation)error="Не удалось подключиться. Повторите поиск."}
 }
 private fun lifecycle(run:Int)=object:ConnectionLifecycleCallback(){
  override fun onConnectionInitiated(id:String,info:ConnectionInfo){
   if(run!=generation||!running||neighbors.size+confirmations.size>=8){client.rejectConnection(id);return}
   if(confirmations.none{it.id==id})confirmations=confirmations+MeshPeer(id,info.endpointName.take(48),info.authenticationDigits)
  }
  override fun onConnectionResult(id:String,result:ConnectionResolution){
   if(run!=generation||!running){client.disconnectFromEndpoint(id);return}
   val peer=approvedNames.remove(id)?:confirmations.find{it.id==id}?:MeshPeer(id,"Сосед")
   confirmations=confirmations.filterNot{it.id==id}
   if(result.status.isSuccess&&approved.remove(id)){
    neighbors=neighbors.filterNot{it.id==id}+peer;status="Соседей: ${neighbors.size}. Сообщения передаются по комнате."
    viewModelScope.launch{for(packet in protocol?.backlog().orEmpty()){if(run!=generation||neighbors.none{it.id==id})break;transmit(listOf(id),packet);delay(250)}}
   }else{approved.remove(id);client.disconnectFromEndpoint(id);error="Соединение не подтверждено обеими сторонами"}
  }
  override fun onDisconnected(id:String){if(run==generation){neighbors=neighbors.filterNot{it.id==id};confirmations=confirmations.filterNot{it.id==id};approved.remove(id);approvedNames.remove(id);status="Соседей: ${neighbors.size}"}}
 }
 fun confirm(peer:MeshPeer,accept:Boolean){
  if(confirmations.none{it.id==peer.id}||!running)return
  if(!accept){confirmations=confirmations.filterNot{it.id==peer.id};approved.remove(peer.id);client.rejectConnection(peer.id);return}
  approved.add(peer.id)
  approvedNames[peer.id]=peer;confirmations=confirmations.filterNot{it.id==peer.id};status="Ждём подтверждения на другом телефоне"
  client.acceptConnection(peer.id,payload(generation)).addOnFailureListener{approved.remove(peer.id);error="Не удалось подтвердить соединение"}
 }
 private fun payload(run:Int)=object:PayloadCallback(){
  override fun onPayloadReceived(id:String,payload:Payload){
   if(run!=generation||!running||neighbors.none{it.id==id})return
   if(payload.type!=Payload.Type.BYTES){client.cancelPayload(payload.id);return}
   val now=android.os.SystemClock.elapsedRealtime()
   if(now-windowStart>=1000){windowStart=now;received=0};if(++received>16)return
   try{
    val p=protocol?:return;val m=p.receive(payload.asBytes()?:return)?:return
    messages=(messages+m).takeLast(100)
    p.relay(m)?.let{transmit(neighbors.filterNot{it.id==id}.map{it.id},it)}
   }catch(_:Exception){error="Пакет отклонён: проверьте пароль комнаты и время на телефонах"}
  }
  override fun onPayloadTransferUpdate(id:String,update:PayloadTransferUpdate){if(run==generation&&update.status==PayloadTransferUpdate.Status.FAILURE)error="Передача соседу не завершена. Доставка всем участникам не подтверждена."}
 }
 private fun transmit(ids:List<String>,bytes:ByteArray){if(ids.isEmpty())return;val run=generation;client.sendPayload(ids,Payload.fromBytes(bytes)).addOnFailureListener{if(run==generation)error="Не удалось передать соседям. Сообщение остаётся в очереди комнаты до 10 минут."}}
 fun send(text:String):Boolean{
  if(!running)return false
  val now=android.os.SystemClock.elapsedRealtime();if(now-lastSent<500){error="Подождите перед следующим сообщением";return false}
  return try{val p=protocol?:return false;val m=p.create(alias,text);lastSent=now;messages=(messages+m).takeLast(100);p.relay(m)?.let{transmit(neighbors.map{it.id},it)};status=if(neighbors.isEmpty())"В очереди до появления соседа, до 10 минут" else "Передача соседям; прочтение не подтверждено";true}catch(_:Exception){error="Сообщение слишком длинное или очередь заполнена";false}
 }
 private fun fail(message:String){stop();error=message}
 fun stop(){++generation;running=false;busy=false;if(nearbyClient.isInitialized()){client.stopAdvertising();client.stopDiscovery();client.stopAllEndpoints()};approved.clear();approvedNames.clear();discovered=emptyList();confirmations=emptyList();neighbors=emptyList();protocol=null;status="Комната отключена. Непереданная очередь очищена."}
 fun clear(){stop();messages=emptyList();error=""}
 override fun onCleared(){stop();super.onCleared()}
}
