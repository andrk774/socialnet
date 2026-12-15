package com.socialnet.mobile
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import androidx.compose.foundation.layout.*
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONObject
@Composable fun ArtistCabinet(api:SocialnetApi,onClose:()->Unit){
 var name by remember{mutableStateOf("")};var bio by remember{mutableStateOf("")};var registered by remember{mutableStateOf(false)};var busy by remember{mutableStateOf(true)};var error by remember{mutableStateOf("")};var tracks by remember{mutableStateOf(emptyList<JSONObject>())};val scope=rememberCoroutineScope()
 val context=LocalContext.current
 val readError = stringResource(R.string.library_read_error)
 val fileTooLarge = stringResource(R.string.library_file_large)
 val uploadError = stringResource(R.string.library_upload_error)
 var release by remember{mutableStateOf<JSONObject?>(null)}
 release?.let { ReleaseEditor(api,it) { release=null } }
 var concert by remember{mutableStateOf<JSONObject?>(null)}
 concert?.let { ConcertEditor(api,it) { concert=null } }
 var deleting by remember{mutableStateOf<JSONObject?>(null)}
suspend fun load(){val data=api.request("/artist/me");name=data.optString("name");bio=data.optString("bio");registered=data.optBoolean("registered");tracks=data.objectItems("tracks")}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){uri->
  if(uri!=null)scope.launch{
   busy=true
   error=""
   try{
    withContext(Dispatchers.IO){
     val resolver=context.contentResolver
     val type=resolver.getType(uri) ?: "application/octet-stream"
     val displayName=try{
      resolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{
       if(it.moveToFirst())it.getString(0) else null
      }
     }catch(_:IllegalArgumentException){null}
     val filename=musicUploadName(displayName,MimeTypeMap.getSingleton().getExtensionFromMimeType(type))
     val bytes=checkNotNull(resolver.openInputStream(uri)){readError}.use{input->
      val out=java.io.ByteArrayOutputStream()
      val buffer=ByteArray(8192)
      while(true){
       val n=input.read(buffer)
       if(n<0)break
       check(out.size()+n<=50*1024*1024){fileTooLarge}
       out.write(buffer,0,n)
      }
      out.toByteArray()
     }
     api.upload("/tracks",filename,type,bytes)
    }
    load()
   }catch(e:CancellationException){throw e}
   catch(e:Exception){error=e.message?.takeIf{it.isNotBlank()} ?: uploadError}
   finally{busy=false}
  }
 }
 deleting?.let{t->AlertDialog(onDismissRequest={deleting=null},title={Text("Удалить трек?")},text={Text(t.optString("title"))},confirmButton={TextButton(onClick={scope.launch{busy=true;try{api.update("/tracks/${t.getString("id")}",JSONObject(),"DELETE");deleting=null;load()}catch(e:Exception){error=e.message.orEmpty();deleting=null}finally{busy=false}}}){Text("Удалить")}},dismissButton={TextButton(onClick={deleting=null}){Text("Отмена")}})}
 LaunchedEffect(Unit){try{load()}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}
 AlertDialog(
  onDismissRequest={if(!busy)onClose()},
  properties=DialogProperties(usePlatformDefaultWidth=false),
  modifier=Modifier.padding(horizontal=16.dp,vertical=24.dp).widthIn(max=560.dp).fillMaxWidth(),
  title={Text(if(registered)"Кабинет артиста"else "Стать исполнителем")},text={Column(Modifier.verticalScroll(rememberScrollState())){
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 Text("Профиль артиста без отметки верификации")
 SocialTextField(name,{name=it.take(100)},label={Text("Имя артиста")},enabled=!busy)
 SocialTextField(bio,{bio=it.take(2000)},label={Text("Об исполнителе")},enabled=!busy)
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 if(registered){TextButton(enabled=!busy,onClick={picker.launch("audio/*")}){Text(stringResource(R.string.library_upload))};Text("Ваши загруженные треки · ${tracks.size}",Modifier.padding(top=16.dp));tracks.forEach{t->Text(t.optString("title"));Text(t.optString("artist"),style=MaterialTheme.typography.bodySmall);TextButton(enabled=!busy,onClick={release=t}){Text("Альбом и маркировка")};TextButton(enabled=!busy,onClick={concert=t}){Text("Концерт")};TextButton(enabled=!busy,onClick={deleting=t}){Text("Удалить трек")}}}
 }},confirmButton={TextButton(enabled=!busy&&name.isNotBlank(),onClick={scope.launch{busy=true;error="";try{api.update("/artist/me",JSONObject().put("name",name).put("bio",bio));load()}catch(e:Exception){error=e.message.orEmpty()}finally{busy=false}}}){Text(if(registered)"Сохранить"else "Зарегистрироваться")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("Закрыть")}})
}
