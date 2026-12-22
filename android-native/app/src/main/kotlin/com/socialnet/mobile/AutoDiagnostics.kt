package com.socialnet.mobile

import android.content.Context
import android.os.Build
import android.util.AtomicFile
import androidx.work.*
import kotlinx.coroutines.CancellationException
import org.json.JSONObject
import java.io.File
import java.util.UUID
import java.util.concurrent.TimeUnit

/** One encrypted, bounded crash report. No exception messages or account data in its body. */
internal object AutoDiagnostics {
    private fun prefs(c:Context)=c.getSharedPreferences("auto-diagnostics",Context.MODE_PRIVATE)
    private fun file(c:Context)=AtomicFile(File(c.noBackupFilesDir,"auto-diagnostic.enc"))
    private val binding="socialnet:auto-diagnostic:v1".toByteArray()
    private fun cipher()=LocalStorageCipher("socialnet_auto_diagnostic_v1")
    // Previous releases assumed consent by default. Never migrate it as explicit consent.
    fun enabled(c:Context): Boolean {
        val preferences = prefs(c)
        val owner = preferences.getString("owner", null)
        return !owner.isNullOrBlank() && preferences.getString("consent-owner-v2", null) == owner
    }
    fun healthEnabled(c: Context) = enabled(c) && Diagnostics.enabled(c) &&
        prefs(c).getBoolean("version-health", false)
    fun enableHealth(c: Context, value: Boolean) {
        prefs(c).edit().putBoolean("version-health", value && enabled(c)).apply()
    }
    suspend fun startup(c: Context, account: Long) {
        if (!healthEnabled(c) || pending(c) != null) return
        val now = System.currentTimeMillis()
        val key = "health-ok-" + BuildConfig.VERSION_CODE
        if (now - prefs(c).getLong(key, 0L) < TimeUnit.DAYS.toMillis(1)) return
        try {
            if (MobileSync.get(c).api.reportHealth(account.toString(), BuildConfig.VERSION_CODE, false) { healthEnabled(c) }) {
                prefs(c).edit().putLong(key, now).apply()
            }
        } catch (e: CancellationException) { throw e }
        catch (_: Exception) { /* A later launch may report startup. */ }
    }
    fun install(c: Context) {
        if (!prefs(c).getBoolean("on-demand-v1", false)) {
            WorkManager.getInstance(c).cancelUniqueWork("auto-diagnostics-periodic")
            prefs(c).edit().putBoolean("on-demand-v1", true).apply()
        }
        if (enabled(c)) schedule(c)
        else if (!prefs(c).getBoolean("migrated-v2", false)) {
            // Stop periodic jobs left by older versions that did not require consent.
            enable(c, false)
            prefs(c).edit().putBoolean("migrated-v2", true).apply()
        }
    }

    @Synchronized fun enable(c:Context,value:Boolean) {
        val consent = if (value) prefs(c).getString("owner", null) else null
        clear(c)
        prefs(c).edit().putString("consent-owner-v2", consent).remove("version-health").remove("enabled").commit()
        if (enabled(c)) schedule(c)
        else {
            WorkManager.getInstance(c).cancelUniqueWork("auto-diagnostics-now")
            WorkManager.getInstance(c).cancelUniqueWork("auto-diagnostics-periodic")
        }
    }
    @Synchronized fun clear(c:Context){file(c).delete()}
    fun lastSent(c:Context)=prefs(c).getLong("sent_at",0)
    @Synchronized fun owner(c:Context,value:String) {
        if (prefs(c).getString("owner", null) != value) {
            clear(c)
            prefs(c).edit().putString("owner",value).remove("consent-owner-v2").remove("version-health").apply()
        }
    }
    @Synchronized fun pending(c:Context):JSONObject? = runCatching {
        val f=file(c);if(!f.baseFile.exists())return@runCatching null
        if(f.baseFile.length()>12000){f.delete();return@runCatching null}
        val p=JSONObject(String(cipher().decrypt(f.readFully(),binding)))
        if(System.currentTimeMillis()-p.getLong("at")>TimeUnit.DAYS.toMillis(7)){f.delete();null}else p
    }.getOrElse{clear(c);null}
    @Synchronized fun capture(c:Context,error:Throwable){
        if(!enabled(c)||pending(c)!=null||System.currentTimeMillis()-lastSent(c)<TimeUnit.DAYS.toMillis(1))return
        val p=JSONObject().put("id",UUID.randomUUID().toString()).put("at",System.currentTimeMillis()).put("owner",prefs(c).getString("owner",""))
            .put("version",BuildConfig.VERSION_CODE).put("health",healthEnabled(c))
            .put("body","SocialNet Android ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})\nAndroid API: ${Build.VERSION.SDK_INT}\n"+DiagnosticText.crash(error))
        val f=file(c);val output=f.startWrite();try{output.write(cipher().encrypt(p.toString().toByteArray(),binding));f.finishWrite(output)}catch(e:Throwable){f.failWrite(output);throw e}
    }
    @Synchronized fun sent(c:Context,id:String){if(pending(c)?.optString("id")==id)clear(c);prefs(c).edit().putLong("sent_at",System.currentTimeMillis()).putString("sent_id",id).commit()}
    fun schedule(c:Context){if(!enabled(c)||!file(c).baseFile.exists())return;val constraints=Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();val manager=WorkManager.getInstance(c)
        manager.enqueueUniqueWork("auto-diagnostics-now",ExistingWorkPolicy.KEEP,OneTimeWorkRequestBuilder<AutoDiagnosticsWorker>().setConstraints(constraints).setBackoffCriteria(BackoffPolicy.EXPONENTIAL,30,TimeUnit.SECONDS).build())
    }
}

class AutoDiagnosticsWorker(c:Context,p:WorkerParameters):CoroutineWorker(c,p){
    override suspend fun doWork():Result{
        val c=applicationContext;if(!AutoDiagnostics.enabled(c)||!Diagnostics.enabled(c))return Result.success()
        return try{
            val api=MobileSync.get(c).api;if(!api.hasSession())return Result.success()
            val report=AutoDiagnostics.pending(c)?:return Result.success()
            val owner=api.request("/users/me",allowOffline=false).getLong("id").toString()
            if(report.optString("owner")!=owner){AutoDiagnostics.clear(c);return Result.success()}
            val id=report.getString("id");val subject="Автодиагностика Android $id"
            // Retrying a lost response first checks this owner's existing report.
            if(!api.deliverDiagnostic(owner,id,subject,report.getString("body")){AutoDiagnostics.enabled(c)&&Diagnostics.enabled(c)}){AutoDiagnostics.clear(c);return Result.success()}
            AutoDiagnostics.sent(c,id)
            if (report.optBoolean("health") && AutoDiagnostics.healthEnabled(c)) {
                try { api.reportHealth(owner, report.getInt("version"), true) { AutoDiagnostics.healthEnabled(c) } }
                catch (e: CancellationException) { throw e }
                catch (_: Exception) { /* Reporting a release metric must never re-submit the ticket. */ }
            }
            Result.success()
        }catch(e:CancellationException){throw e}catch(_:Exception){Result.retry()}
    }
}
