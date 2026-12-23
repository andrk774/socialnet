plugins { id("com.android.application") }

android {
    namespace = "com.socialnet.tv"
    compileSdk { version = release(37) { minorApiLevel = 1 } }
    defaultConfig {
        applicationId = "com.socialnet.tv"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
    }
}
dependencies { testImplementation("junit:junit:4.13.2") }
