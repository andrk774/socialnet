package com.socialnet.mobile

import android.app.Application
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.compose.viewModel
import kotlinx.coroutines.*
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

internal data class AppRelease(val code:Long,val name:String,val size:Long,val sha256:String,val url:String,val notes:String)

internal object UpdatePolicy {
    const val MAX_SIZE=250L*1024*1024
    fun trustedUrl(base:String,url:String):Boolean = runCatching {
        val origin=URI(base);val target=URI(url)
        target.scheme=="https" && target.host==origin.host && target.port==origin.port &&
            target.userInfo==null && target.fragment==null && target.query==null &&
            target.path.startsWith("/static/downloads/android/") && !target.path.contains("..")
    }.getOrDefault(false)
    fun validate(release:AppRelease,base:String) {
        require(release.code>0 && release.name.isNotBlank() && release.size in 1..MAX_SIZE &&
            release.sha256.matches(Regex("[a-f0-9]{64}")) && trustedUrl(base,release.url)) { "Некорректные сведения об обновлении" }
    }
}

/** Public, credential-free endpoint. Never reuse the authenticated API client for APK downloads. */
internal class UpdateRepository(private val context:Context) {
    @Volatile private var activeDownload:okhttp3.Call?=null
    fun cancelDownload(){activeDownload?.cancel()}
    private val base=BuildConfig.SERVER_URL
    private val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
        .connectTimeout(20,TimeUnit.SECONDS).readTimeout(45,TimeUnit.SECONDS).callTimeout(15,TimeUnit.MINUTES).build()
    private val directory=File(context.cacheDir,"app-updates").apply{mkdirs()}
    suspend fun latest():AppRelease?=withContext(Dispatchers.IO) {
        val channel=if(BuildConfig.DEBUG)"debug" else "release"
        val url=base.trimEnd('/')+"/static/downloads/android/$channel.json"
        require(UpdatePolicy.trustedUrl(base,url)) { "Обновления требуют HTTPS-сервер" }
        client.newCall(Request.Builder().url(url).header("Cache-Control","no-cache").build()).execute().use { response ->
            if(response.code==404)return@withContext null
            check(response.isSuccessful){"Сервер обновлений недоступен (${response.code})"}
            val bytes=response.body.byteStream().use{input->val output=java.io.ByteArrayOutputStream();val buffer=ByteArray(4096);while(output.size()<=65536){val n=input.read(buffer);if(n<0)break;output.write(buffer,0,n)};output.toByteArray()}
            check(bytes.size<=65536){"Некорректный ответ сервера обновлений"}
            val json=JSONObject(bytes.toString(Charsets.UTF_8))
            check(json.getString("packageName")==context.packageName){"Обновление предназначено для другого приложения"}
            check(json.getInt("minSdk")<=Build.VERSION.SDK_INT){"Для обновления требуется более новая версия Android"}
            AppRelease(json.getLong("versionCode"),json.getString("versionName"),json.getLong("size"),
                json.getString("sha256"),json.getString("url"),json.optString("notes")).also{UpdatePolicy.validate(it,base)}
        }
    }
    fun downloaded(release:AppRelease)=File(directory,release.sha256+".apk")
    suspend fun download(release:AppRelease,progress:(Float)->Unit):File=withContext(Dispatchers.IO) {
        UpdatePolicy.validate(release,base)
        val target=downloaded(release)
        if(target.exists()){verify(target,release);return@withContext target}
        check(directory.usableSpace>release.size+20L*1024*1024){"Недостаточно места для обновления"}
        val partial=File(directory,"download.part")
        // Only this private updater directory; keep the selected verified APK for retries.
        directory.listFiles()?.filter{it!=target}?.forEach{it.delete()}
        val call=client.newCall(Request.Builder().url(release.url).build())
        activeDownload=call
        try {
            call.execute().use { response ->
                check(response.isSuccessful){"Не удалось скачать обновление (${response.code})"}
                val length=response.body.contentLength()
                check(length==-1L || length==release.size){"Размер обновления изменился. Проверьте версию снова"}
                response.body.byteStream().use{input->partial.outputStream().use{output->
                    val buffer=ByteArray(64*1024);var total=0L;var last=-1
                    while(true){ensureActive();val count=input.read(buffer);if(count<0)break
                        total+=count;check(total<=release.size){"Файл обновления превышает заявленный размер"}
                        output.write(buffer,0,count)
                        val percent=(total*100/release.size).toInt()
                        if(percent!=last){last=percent;withContext(Dispatchers.Main){progress(total.toFloat()/release.size)}}
                    }
                }}
            }
            verify(partial,release)
            check(partial.renameTo(target)){"Не удалось сохранить обновление"}
            target
        } finally {activeDownload=null;call.cancel();partial.delete()}
    }
    @Suppress("DEPRECATION")
    fun verify(file:File,release:AppRelease) {
        check(file.length()==release.size){"Обновление загружено не полностью. Повторите скачивание"}
        val digest=MessageDigest.getInstance("SHA-256")
        file.inputStream().use{input->val buffer=ByteArray(65536);while(true){val n=input.read(buffer);if(n<0)break;digest.update(buffer,0,n)}}
        check(digest.digest().joinToString(""){"%02x".format(it)}==release.sha256){"Проверка целостности обновления не пройдена"}
        val pm=context.packageManager
        val flags=if(Build.VERSION.SDK_INT>=28)PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val candidate=pm.getPackageArchiveInfo(file.absolutePath,flags)?:error("Не удалось прочитать APK")
        val installed=pm.getPackageInfo(context.packageName,flags)
        fun version(info:PackageInfo)=if(Build.VERSION.SDK_INT>=28)info.longVersionCode else info.versionCode.toLong()
        fun signatures(info:PackageInfo)= (if(Build.VERSION.SDK_INT>=28)info.signingInfo?.apkContentsSigners else info.signatures)
            ?.map{it.toCharsString()}?.toSet().orEmpty()
        check(candidate.packageName==context.packageName && version(candidate)==release.code && version(candidate)>version(installed)) {"APK не является новой версией SocialNet"}
        check(signatures(installed).isNotEmpty() && signatures(candidate)==signatures(installed)){"Подпись обновления отличается от установленного приложения"}
        check((candidate.applicationInfo?.minSdkVersion?:Int.MAX_VALUE)<=Build.VERSION.SDK_INT){"Эта версия Android не поддерживается"}
    }
}

class AppUpdateModel(app:Application):AndroidViewModel(app) {
    private val repository=UpdateRepository(app)
    internal var release by mutableStateOf<AppRelease?>(null);private set
    var busy by mutableStateOf(false);private set
    var progress by mutableStateOf<Float?>(null);private set
    var ready by mutableStateOf(false);private set
    var status by mutableStateOf("Проверьте, доступна ли новая версия");private set
    private var job:Job?=null
    fun checkUpdate(){if(busy)return;job=viewModelScope.launch{
        busy=true;ready=false;release=null;status="Проверяем обновления…"
        try{val result=repository.latest();release=result?.takeIf{it.code>BuildConfig.VERSION_CODE}
            status=when{result==null->"Для этой сборки пока нет опубликованных обновлений";release==null->"У вас актуальная версия";else->"Доступна версия ${result.name}"}
        }catch(e:CancellationException){throw e}catch(e:Exception){status=e.message?:"Не удалось проверить обновления. Повторите попытку"}finally{busy=false}
    }}
    fun download(){val selected=release?:return;if(busy)return;job=viewModelScope.launch{
        busy=true;ready=false;progress=0f;status="Скачиваем обновление…"
        try{repository.download(selected){progress=it};ready=true;status="Обновление проверено и готово к установке"}
        catch(e:CancellationException){status="Скачивание отменено";throw e}
        catch(e:Exception){status=e.message?:"Не удалось скачать обновление. Повторите попытку"}
        finally{busy=false;progress=null}
    }}
    fun cancel(){job?.cancel();repository.cancelDownload()}
    override fun onCleared(){repository.cancelDownload();super.onCleared()}
    fun install(context:Context){val selected=release?:return;if(busy||!ready)return
        job=viewModelScope.launch{busy=true
            try{
                withContext(Dispatchers.IO){repository.verify(repository.downloaded(selected),selected)}
                if(!context.packageManager.canRequestPackageInstalls()){
                    status="Разрешите установку обновлений для SocialNet, затем вернитесь и нажмите «Установить»"
                    context.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+context.packageName)))
                }else{
                    val uri=FileProvider.getUriForFile(context,context.packageName+".files",repository.downloaded(selected))
                    context.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
                    status="Подтвердите обновление в окне Android. При отмене можно повторить установку"
                }
            }catch(e:CancellationException){throw e}catch(e:Exception){status=e.message?:"Не удалось открыть установку"}finally{busy=false}
        }
    }
}

@Composable fun AppUpdates() {
    val model:AppUpdateModel=viewModel();val context=LocalContext.current
    LaunchedEffect(Unit){model.checkUpdate()}
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)){
        Text("SocialNet",style=MaterialTheme.typography.headlineMedium)
        Text("Установлена версия ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})")
        if(BuildConfig.DEBUG)Text("Тестовая сборка · отдельный канал обновлений",color=MaterialTheme.colorScheme.onSurfaceVariant)
        Card(Modifier.fillMaxWidth()){Column(Modifier.padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            Text(model.status,style=MaterialTheme.typography.titleMedium)
            model.release?.let{release->Text("${"%.1f".format(release.size/1048576.0)} МБ");if(release.notes.isNotBlank())Text(release.notes)}
            if(model.busy){model.progress?.let{value->LinearProgressIndicator(progress={value},modifier=Modifier.fillMaxWidth());Text("${(value*100).toInt()} %") }?:LinearProgressIndicator(Modifier.fillMaxWidth())}
            if(model.release!=null){Button(enabled=!model.busy,onClick={if(model.ready)model.install(context)else model.download()},modifier=Modifier.fillMaxWidth()){Text(if(model.ready)"Установить"else "Скачать обновление")}}
            if(model.busy&&model.progress!=null)TextButton(onClick=model::cancel){Text("Отменить скачивание")}
            OutlinedButton(enabled=!model.busy,onClick=model::checkUpdate,modifier=Modifier.fillMaxWidth()){Text("Проверить обновления")}
        }}
        Text("Установка откроется в системном окне Android. Обновление сохраняет аккаунт и данные приложения.",color=MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
