package com.socialnet.mobile

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.net.*
import javax.xml.parsers.DocumentBuilderFactory
import kotlinx.coroutines.*
import org.w3c.dom.Element

private const val renderer="urn:schemas-upnp-org:device:MediaRenderer:1"
private val service=Regex("urn:schemas-upnp-org:service:AVTransport:[1-3]")
internal data class Renderer(val name:String,val control:URI,val transport:String)

// Only accept renderer descriptions and control paths on the responding local TV.
internal fun localTV(uri:URI,peer:InetAddress):Boolean =
    peer is Inet4Address && peer.isSiteLocalAddress && !peer.isLoopbackAddress &&
    uri.host==peer.hostAddress && uri.scheme=="http" && uri.userInfo==null &&
    uri.fragment==null && (uri.port==-1||uri.port in 1..65535)

internal fun rendererInfo(data:ByteArray,base:URI,peer:InetAddress):Renderer? {
    if(!localTV(base,peer))return null
    val xml=data.toString(Charsets.UTF_8)
    if(xml.contains("<!DOCTYPE",true)||xml.contains("<!ENTITY",true)||'\u0000' in xml)return null
    val factory=DocumentBuilderFactory.newInstance().apply{isNamespaceAware=true;isExpandEntityReferences=false}
    val doc=factory.newDocumentBuilder().parse(xml.byteInputStream())
    fun Element.field(name:String)=getElementsByTagNameNS("*",name).item(0)?.textContent?.trim().orEmpty()
    val device=doc.getElementsByTagNameNS("*","device").item(0) as? Element?:return null
    if(!device.field("deviceType").startsWith("urn:schemas-upnp-org:device:MediaRenderer:"))return null
    val services=device.getElementsByTagNameNS("*","service")
    for(i in 0 until services.length){
        val node=services.item(i) as Element
        val type=node.field("serviceType")
        if(!service.matches(type))continue
        val url=node.field("controlURL")
        if(url.isBlank())continue
        val root=doc.getElementsByTagNameNS("*","URLBase").item(0)?.textContent?.trim()
        val control=(if(root.isNullOrBlank())base else URI(root)).resolve(url)
        if(localTV(control,peer))return Renderer(device.field("friendlyName").take(60).ifBlank{"Телевизор"},control,type)
    }
    return null
}

private fun BufferedInputStream.line():String {
    val text=StringBuilder()
    while(text.length<4096){
        val v=read()
        require(v!=-1)
        if(v==10)return text.toString().trimEnd()
        text.append(v.toChar())
    }
    error("Длинный заголовок")
}

// DLNA AVTransport uses local HTTP. Keep it isolated from the app's HTTPS
// client, with no cookies, DNS names, redirects, credentials or cloud proxy.
private fun deviceRequest(net:Network,peer:InetAddress,url:URI,soap:String="",action:String=""):ByteArray {
    require(localTV(url,peer))
    val port=if(url.port==-1)80 else url.port
    val target=url.rawPath.ifBlank{"/"}+(url.rawQuery?.let{"?$it"}?:"")
    require(target.startsWith("/")&&!target.startsWith("//"))
    val payload=soap.toByteArray()
    val req=buildString{
        append(if(soap.isBlank())"GET" else "POST")
        append(" $target HTTP/1.1\r\nHost: ${peer.hostAddress}:$port\r\nConnection: close\r\n")
        if(soap.isNotBlank())append("Content-Type: text/xml; charset=utf-8\r\nSOAPACTION: \"$action\"\r\nContent-Length: ${payload.size}\r\n")
        append("\r\n")
    }
    net.socketFactory.createSocket().use{sock->
        sock.connect(InetSocketAddress(peer,port),1800)
        sock.soTimeout=2400
        sock.getOutputStream().apply{write(req.toByteArray());write(payload);flush()}
        val input=sock.getInputStream().buffered()
        require(input.line().substringAfter(" ").startsWith("2"))
        if(soap.isNotBlank())return byteArrayOf()
        val max=256*1024
        var chunked=false;var length=max
        var lines=0
        while(true){
            require(++lines<=80)
            val h=input.line().lowercase()
            if(h.isEmpty())break
            if(h.startsWith("transfer-encoding:")&&h.contains("chunked"))chunked=true
            if(h.startsWith("content-length:"))length=h.substringAfter(":").trim().toInt().also{require(it in 0..max)}
        }
        val out=ByteArrayOutputStream()
        val buf=ByteArray(4096)
        do{
            var left=if(chunked)input.line().substringBefore(';').trim().toInt(16) else length
            require(left in 0..max-out.size())
            if(left==0)break
            while(left>0){
                val count=input.read(buf,0,minOf(buf.size,left))
                if(count<0){require(!chunked);break}
                out.write(buf,0,count);left-=count
            }
            if(chunked)require(input.line().isEmpty())
        }while(chunked)
        return out.toByteArray()
    }
}

private suspend fun discoverTVs(net:Network):List<Renderer> = withContext(Dispatchers.IO){
    val locations=linkedMapOf<InetAddress,URI>()
    DatagramSocket().use{socket->
        net.bindSocket(socket)
        socket.soTimeout=450
        val msg=("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: \"ssdp:discover\"\r\nMX: 2\r\nST: $renderer\r\n\r\n").toByteArray()
        socket.send(DatagramPacket(msg,msg.size,InetAddress.getByName("239.255.255.250"),1900))
        val until=System.nanoTime()+2600000000L
        while(isActive&&System.nanoTime()<until&&locations.size<12){
            val reply=DatagramPacket(ByteArray(4096),4096)
            try{socket.receive(reply)}catch(_:SocketTimeoutException){continue}
            val headers=String(reply.data,0,reply.length).lines()
            if(!headers.first().startsWith("HTTP/1.1 200"))continue
            fun header(key:String)=headers.firstOrNull{it.startsWith("$key:",true)}?.substringAfter(":")?.trim()
            if(header("ST")!=renderer)continue
            val url=runCatching{URI(header("LOCATION")?:"")}.getOrNull()?:continue
            if(localTV(url,reply.address))locations[reply.address]=url
        }
    }
    locations.map{(peer,url)->async{runCatching{rendererInfo(deviceRequest(net,peer,url),url,peer)}.getOrNull()}}.awaitAll().filterNotNull()
}

private suspend fun Renderer.command(net:Network,op:String,arg:String="")=withContext(Dispatchers.IO){
    val body="""<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body><u:$op xmlns:u="$transport"><InstanceID>0</InstanceID>$arg</u:$op></s:Body></s:Envelope>"""
    deviceRequest(net,InetAddress.getByName(control.host),control,body,"$transport#$op")
}

@Composable
internal fun DlnaPanel(context:Context,media:TvMedia,pause:()->Unit){
    val manager=remember{context.getSystemService(ConnectivityManager::class.java)}
    val net=manager.activeNetwork?:return
    if(manager.getNetworkCapabilities(net)?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)!=true)return
    var devices by remember(net){mutableStateOf(emptyList<Renderer>())}
    var busy by remember{mutableStateOf(false)}
    var selected by remember(media.url){mutableStateOf<Renderer?>(null)}
    var message by remember{mutableStateOf("")}
    var retry by remember{mutableIntStateOf(0)}
    val scope=rememberCoroutineScope()
    LaunchedEffect(net,retry){
        message="Ищем телевизоры DLNA…"
        devices=runCatching{discoverTVs(net)}.getOrDefault(emptyList())
        message=if(devices.isEmpty())"Устройства DLNA не найдены" else ""
    }
    fun run(tv:Renderer,op:String){
        busy=true;message=""
        scope.launch{
            try{
                if(op=="Load"){
                    val problem=TvSender.check(media)
                    if(problem!=null){message=problem;return@launch}
                    tv.command(net,"SetAVTransportURI","<CurrentURI>${media.url}</CurrentURI><CurrentURIMetaData/>")
                    tv.command(net,"Play","<Speed>1</Speed>")
                    selected=tv;pause()
                }else{
                    tv.command(net,op,if(op=="Play")"<Speed>1</Speed>" else "")
                    if(op=="Stop")selected=null
                }
            }catch(e:CancellationException){throw e}
            catch(_:Exception){message="Телевизор не принял команду. Проверьте поддержку формата и HTTPS."}
            finally{busy=false}
        }
    }
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
        Text("DLNA",style=MaterialTheme.typography.titleMedium)
        TextButton({retry++},enabled=!busy){Text("Повторить поиск")}
    }
    if(message.isNotEmpty())Text(message,style=MaterialTheme.typography.bodySmall)
    devices.forEach{device->
        OutlinedButton({run(device,"Load")},enabled=!busy){Text("Передать · "+device.name)}
    }
    selected?.let{tv->
        Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            TextButton({run(tv,"Pause")},enabled=!busy){Text("Пауза")}
            TextButton({run(tv,"Play")},enabled=!busy){Text("Играть")}
            TextButton({run(tv,"Stop")},enabled=!busy){Text("Стоп")}
        }
    }
}
