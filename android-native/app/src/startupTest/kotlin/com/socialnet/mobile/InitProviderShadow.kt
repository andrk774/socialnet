package com.socialnet.mobile

import androidx.startup.InitializationProvider
import androidx.work.WorkManager
import org.robolectric.Robolectric
import org.robolectric.annotation.Implements
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.RealObject
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowApplication

// Android instantiates manifest providers before Application.onCreate.
// Robolectric doesn't run the AndroidX Startup provider by default.
@Implements(SocialnetApplication::class)
class InitProviderShadow : ShadowApplication() {
    @RealObject private lateinit var actual: SocialnetApplication
    @Implementation
    fun onCreate() {
        if(!WorkManager.isInitialized()) {
            Robolectric.setupContentProvider(InitializationProvider::class.java,actual.packageName+".androidx-startup")
        }
        check(WorkManager.isInitialized())
        Shadow.directlyOn<Void?,SocialnetApplication>(actual,SocialnetApplication::class.java,"onCreate")
    }
}
