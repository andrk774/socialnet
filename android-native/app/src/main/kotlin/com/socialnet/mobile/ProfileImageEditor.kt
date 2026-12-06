package com.socialnet.mobile

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.*
import org.json.JSONObject

@Composable fun ProfileImageEditor(api:SocialnetApi,kind:String,onClose:()->Unit,onSaved:()->Unit){
 val context=LocalContext.current;val scope=rememberCoroutineScope()
 var uri by remember{mutableStateOf<android.net.Uri?>(null)}
 var mediaId by remember{mutableStateOf<String?>(null)}
 var busy by remember{mutableStateOf(false)};var error by remember{mutableStateOf("")}
 val picker=rememberLauncherForActivityResult(ActivityResultContracts.GetContent()){if(it!=null){uri=it;mediaId=null;error=""}}
 AlertDialog(onDismissRequest={if(!busy)onClose()},title={Text(if(kind=="cover")"Изменить обложку"else "Изменить фото профиля")},text={Column{
 Text("Выберите JPEG, PNG или GIF до 10 МБ.")
 TextButton(enabled=!busy,onClick={picker.launch("image/*")}){Text(if(uri==null)"Выбрать фотографию"else "Выбрать другую")}
 uri?.let{selected->AndroidView(factory={android.widget.ImageView(it).apply{scaleType=android.widget.ImageView.ScaleType.FIT_CENTER}},update={it.setImageURI(selected)},modifier=Modifier.fillMaxWidth().height(180.dp))}
 if(busy)LinearProgressIndicator(Modifier.fillMaxWidth())
 if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error)
 }},confirmButton={TextButton(enabled=uri!=null&&!busy,onClick={scope.launch{
 busy=true;error=""
 try{
 if(mediaId==null){val selected=uri!!;val bytes=withContext(Dispatchers.IO){context.contentResolver.openInputStream(selected)?.use{input->val out=java.io.ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){ensureActive();val n=input.read(buffer);if(n<0)break;require(out.size()+n<=10*1024*1024){"Фото должно быть не больше 10 МБ"};out.write(buffer,0,n)};out.toByteArray()}?:error("Не удалось открыть фото")};mediaId=api.upload("/media","profile-photo",context.contentResolver.getType(selected)?:"image/jpeg",bytes).getString("id")}
 api.update("/users/me/$kind",JSONObject().put("media_id",mediaId),"PUT")
 onSaved()
 }catch(e:CancellationException){throw e}catch(e:Exception){error=if(e is ApiFailure&&e.status==428)"Подтвердите актуальные условия в настройках аккаунта."else e.message?:"Не удалось сохранить фото"}finally{busy=false}
 }}){Text(if(busy)"Сохранение…"else "Сохранить")}},dismissButton={TextButton(enabled=!busy,onClick=onClose){Text("Отмена")}})
}
