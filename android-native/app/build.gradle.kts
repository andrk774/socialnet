import java.security.MessageDigest
import java.net.URI

plugins { id("com.android.application"); id("org.jetbrains.kotlin.plugin.compose"); id("com.google.gms.google-services") apply false }
// Firebase belongs to the deployment. Source-only builds work without its config.
if (file("google-services.json").isFile) apply(plugin = "com.google.gms.google-services")
val vkImportAssets=tasks.register<Sync>("vkImportAssets") {
 from(rootProject.file("../tools/music-bridge")) { include("core.js","collect.js","playing.js","stream-parser.js") }
 from(rootProject.file("../web/static")) { include("mobile-layout.css") }
 into(layout.buildDirectory.dir("generated/vkImportAssets/vk-import"))
}
// Ship the same client modules and game engines used by this server revision.
val sectionAssets=tasks.register<Sync>("sectionAssets") {
 from(rootProject.file("../web/static")) {
  include("index.html","*.js","*.css","*.svg","app/*.js","vendor/**","games/**")
  exclude("games/**/sw.js","games/sw.js","games/offline.mjs","**/*.map")
 }
 into(layout.buildDirectory.dir("generated/sectionAssets/client"))
}
tasks.configureEach { if(name=="preBuild")dependsOn(vkImportAssets,sectionAssets) }
val serverUrl = providers.gradleProperty("socialnetServerUrl")
 .orElse(providers.environmentVariable("SOCIALNET_SERVER_URL")).orElse("https://social.mangoecosystem.ru/").orNull?.trim()?.trimEnd('/')?.plus("/")
if (serverUrl != null) {
 val uri = URI(serverUrl)
 require(uri.scheme == "https" && !uri.host.isNullOrBlank() && uri.userInfo == null && uri.query == null && uri.fragment == null && !uri.host.endsWith(".invalid")) {
  "socialnetServerUrl must be a real HTTPS server URL without credentials, query or fragment"
 }
}
val verifyReleaseServer by tasks.registering {
 doLast { require(serverUrl != null) { "Set -PsocialnetServerUrl=https://YOUR-SERVER/ or SOCIALNET_SERVER_URL before building release" } }
}
tasks.configureEach {
 if (name == "preReleaseBuild") dependsOn(verifyReleaseServer)
}
android {
 namespace = "com.socialnet.mobile"
 // Keep gallery requests static. LiveGif explicitly opts in after validating frame limits.
 packaging.resources.excludes += "META-INF/services/coil3.util.DecoderServiceLoaderTarget"
 sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/vkImportAssets").get().asFile)
 sourceSets.getByName("main").assets.srcDir(layout.buildDirectory.dir("generated/sectionAssets").get().asFile)
 sourceSets.getByName("test").resources.srcDir(rootProject.file("../testdata"))
 compileSdk { version = release(37) { minorApiLevel = 1 } }
 buildToolsVersion = "36.0.0"
 defaultConfig { applicationId = "com.socialnet.mobile"; minSdk = 26; targetSdk = 37; versionCode = providers.gradleProperty("socialnetVersionCode").orElse("57").get().toInt(); versionName = providers.gradleProperty("socialnetVersionName").orElse("0.2.42").get(); testInstrumentationRunner = "com.socialnet.mobile.MusicInstrumentation" }
 buildFeatures { compose = true; buildConfig = true }
 defaultConfig { manifestPlaceholders["musicLinkHost"] = URI(serverUrl ?: "https://social.mangoecosystem.ru/").host }
 compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
 buildTypes {
  debug {
   buildConfigField("String","SERVER_URL","\"${serverUrl ?: "http://127.0.0.1:8080/"}\"")
   if (providers.gradleProperty("socialnetPostsPreview").orNull == "true") {
    applicationIdSuffix = ".postpreview"
    versionNameSuffix = "-posts"
    manifestPlaceholders["appLabel"] = "SocialNet Посты"
   }
  }
  release { buildConfigField("String","SERVER_URL","\"${serverUrl.orEmpty()}\"") }
 }
 defaultConfig { manifestPlaceholders["appLabel"] = "socialnet" }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
dependencies {
 implementation("io.github.alexzhirkevich:compottie-lite:2.4.0")
 implementation("io.github.panpf.zoomimage:zoomimage-compose-coil3:1.7.0")
 implementation("io.coil-kt.coil3:coil-gif:3.6.3")
 implementation("pl.droidsonroids.gif:android-gif-drawable:1.2.34")
 implementation("io.github.webrtc-sdk:android:150.7871.10")
 implementation("androidx.health.connect:connect-client:1.1.0")
 val media3Version = "1.11.1"
 implementation("androidx.media3:media3-exoplayer:$media3Version")
 implementation("androidx.media3:media3-exoplayer-hls:$media3Version")
 implementation("androidx.media3:media3-session:$media3Version")
 implementation("androidx.media3:media3-transformer:$media3Version")
 implementation("androidx.media3:media3-effect:$media3Version")
 implementation("androidx.media3:media3-ui:$media3Version")
 implementation("sh.calvin.reorderable:reorderable:3.1.0")
 implementation("androidx.media3:media3-datasource-okhttp:$media3Version")
 implementation(platform("com.google.firebase:firebase-bom:35.2.0"))
 implementation("com.google.firebase:firebase-messaging")
 implementation("androidx.camera:camera-camera2:1.4.2")
 implementation("androidx.camera:camera-lifecycle:1.4.2")
 implementation("androidx.camera:camera-view:1.4.2")
 implementation("androidx.camera:camera-video:1.4.2")
 implementation("androidx.exifinterface:exifinterface:1.3.7")
 implementation("com.google.mlkit:face-detection:16.1.7")
 implementation("com.google.mlkit:image-labeling:17.0.9")
 implementation("com.google.mlkit:segmentation-selfie:16.0.0-beta6")
 implementation("com.google.zxing:core:3.5.3")
 implementation("com.google.android.gms:play-services-cast-framework:23.0.0")
 implementation("androidx.mediarouter:mediarouter:1.9.0")
 implementation("com.google.android.gms:play-services-nearby:19.5.1")
 implementation("androidx.work:work-runtime-ktx:2.10.1")
 implementation(platform("androidx.compose:compose-bom:2026.03.01"))
 implementation("androidx.activity:activity-compose:1.10.1")
 implementation("androidx.compose.material3:material3")
 implementation("androidx.compose.material:material-icons-extended")
 implementation("androidx.compose.ui:ui")
 implementation("androidx.compose.foundation:foundation")
 implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
 implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
 implementation("com.squareup.okhttp3:okhttp:5.1.0")
 testImplementation("junit:junit:4.13.2")
}

// Enable the separate device simulation suite only when explicitly requested.
// Production and normal unit test builds keep the same dependencies and resources.
if (providers.gradleProperty("socialnetStartupTests").orNull == "true") {
 android.sourceSets.getByName("test").kotlin.srcDir("src/startupTest/kotlin")
 android.testOptions.unitTests.isIncludeAndroidResources = true
 val offlineSdk = providers.gradleProperty("robolectricSdkDir").orNull
 tasks.withType<Test>().configureEach {
  maxHeapSize = "2g"
  if (offlineSdk != null) {
   systemProperty("robolectric.offline", "true")
   systemProperty("robolectric.dependency.dir", offlineSdk)
  }
 }
 dependencies {
  testImplementation("org.robolectric:robolectric:4.16.1")
  testImplementation("androidx.compose.ui:ui-test-junit4:1.10.6")
  debugImplementation("androidx.compose.ui:ui-test-manifest:1.10.6")
  testImplementation("androidx.work:work-testing:2.10.1")
 }
}

// Optional official Compose reports use the same Kotlin compiler as the app.
if (providers.gradleProperty("mangoComposeMetrics").orNull == "true") {
 composeCompiler {
  reportsDestination.set(layout.buildDirectory.dir("compose/reports"))
  metricsDestination.set(layout.buildDirectory.dir("compose/metrics"))
 }
}

// Official Android runtime. The model is separate and fetched on the phone only by request.
abstract class PrepareSherpaRuntime : DefaultTask() {
    @get:OutputFile abstract val aar: RegularFileProperty
    @get:Optional @get:InputFile abstract val localCopy: RegularFileProperty
    @get:Input abstract val sha256: Property<String>
    @get:Input abstract val releaseUrl: Property<String>
    @get:Input abstract val offline: Property<Boolean>

    @TaskAction fun prepare() {
        val file = aar.get().asFile
        fun verify(input: File): Boolean = input.isFile && input.length() == 58117176L &&
            MessageDigest.getInstance("SHA-256").digest(input.readBytes()).joinToString("") { "%02x".format(it) } == sha256.get()
        if (verify(file)) return
        file.parentFile.mkdirs()
        val temp = File.createTempFile("sherpa-", ".part", file.parentFile)
        try {
            val local = localCopy.orNull?.asFile
            if (local != null) local.copyTo(temp, overwrite = true) else {
                check(!offline.get()) { "Offline build requires MANGO_SHERPA_AAR pointing to the official 2.0.4 Android runtime" }
                val connection = URI(releaseUrl.get()).toURL().openConnection()
                connection.connectTimeout = 20000
                connection.readTimeout = 90000
                connection.getInputStream().use { src -> temp.outputStream().use { dst -> src.copyTo(dst) } }
            }
            check(verify(temp)) { "Invalid sherpa-onnx 2.0.4 Android runtime checksum" }
            temp.copyTo(file, overwrite = true)
        } finally { temp.delete() }
    }
}

val prepareSherpaRuntime = tasks.register<PrepareSherpaRuntime>("prepareSherpaRuntime") {
    aar.set(layout.buildDirectory.file("sherpa/sherpa-onnx-2.0.4.aar"))
    localCopy.fileProvider(providers.environmentVariable("MANGO_SHERPA_AAR").map { File(it) })
    sha256.set("1a0408dd0b315e20c2f7a340476c56e5581e923f44e0dc38e9f7750640905efc")
    releaseUrl.set("https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-2.0.4.aar")
    offline.set(gradle.startParameter.isOffline)
}
dependencies { implementation(files(prepareSherpaRuntime.flatMap { it.aar })) }
// Android uses only the JNI bridge and libonnxruntime; omit the standalone C/C++ APIs.
android.packaging.jniLibs.excludes += setOf("**/libsherpa-onnx-c-api.so", "**/libsherpa-onnx-cxx-api.so")
