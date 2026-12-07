package com.socialnet.mobile

import android.content.Context
import java.io.File

internal suspend fun verifyAppUpdate(context:Context):String {
    val repository=UpdateRepository(context)
    val release=checkNotNull(repository.latest())
    val installed=context.packageManager.getPackageInfo(context.packageName,0)
    @Suppress("DEPRECATION")
    val installedCode=if(android.os.Build.VERSION.SDK_INT>=28)installed.longVersionCode else installed.versionCode.toLong()
    if(release.code==installedCode)return "PASS: Galaxy fetched the live update manifest; installed version is current; no downgrade offered. Version=${release.name}\n"
    check(release.code>installedCode){"Server release is older than installed QA build"}
    var progress=0f
    val file=repository.download(release){progress=it}
    repository.verify(file,release)
    check(runCatching{repository.verify(file,release.copy(sha256="0".repeat(64)))}.isFailure)
    check(runCatching{repository.verify(file,release.copy(code=release.code+1))}.isFailure)
    val partial=File(context.cacheDir,"app-updates/qa-truncated.apk")
    try{partial.writeBytes(byteArrayOf(0x50,0x4b));check(runCatching{repository.verify(partial,release)}.isFailure)}finally{partial.delete()}
    check(repository.download(release){}==file)
    return "PASS: HTTPS manifest; actual APK download; SHA-256, package, signing certificate and newer version verified; truncated APK, bad hash and wrong version rejected; verified download reused. Progress=$progress\n"
}
