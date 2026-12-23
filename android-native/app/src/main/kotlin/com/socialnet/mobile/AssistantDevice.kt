package com.socialnet.mobile

import android.app.SearchManager
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.Uri
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.MediaStore
import android.provider.Settings
import android.speech.RecognizerIntent
import com.socialnet.mobile.RoutineAction.*

internal fun speechPrompt(language: String = "ru-RU") = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    .putExtra(RecognizerIntent.EXTRA_PROMPT, "Скажите команду или вопрос")

/** The phone, SMS, calendar and alarm apps show their own UI. Never send or place a call. */
internal fun externalCommand(step: RoutineStep): Intent? {
    val value = step.value
    return when (step.action) {
        ROUTE -> if (value.isBlank()) Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MAPS)
            else Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + Uri.encode(value)))
        DIAL -> Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(value, "+")))
        SMS -> Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).putExtra("sms_body", value)
        ALARM -> if (value.isBlank()) Intent(AlarmClock.ACTION_SHOW_ALARMS) else
            Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR, value.substringBefore(':').toInt())
                .putExtra(AlarmClock.EXTRA_MINUTES, value.substringAfter(':').toInt())
                .putExtra(AlarmClock.EXTRA_SKIP_UI, false)
        TIMER -> Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_SKIP_UI, false).apply {
            if (value.isNotEmpty()) putExtra(AlarmClock.EXTRA_LENGTH, value.toInt() * 60)
        }
        REMIND -> Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE, value)
        PHOTO -> Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA)
        VIDEO -> Intent(MediaStore.INTENT_ACTION_VIDEO_CAMERA)
        LIGHT -> Intent(Settings.ACTION_DISPLAY_SETTINGS)
        WEB -> Intent(Intent.ACTION_WEB_SEARCH).putExtra(SearchManager.QUERY, value)
        TRANSLATE -> Intent(Intent.ACTION_TRANSLATE).putExtra(Intent.EXTRA_TEXT, value).setType("text/plain")
        else -> null
    }
}

internal fun launchCommand(context: Context, step: RoutineStep) {
    val intent = when (step.action) {
        HOME -> context.packageManager.getLaunchIntentForPackage("com.google.android.apps.chromecast.app")
        LENS -> context.packageManager.getLaunchIntentForPackage("com.google.ar.lens")
        else -> externalCommand(step)
    } ?: error("Приложение не установлено")
    try {
        context.startActivity(intent)
    } catch (e: android.content.ActivityNotFoundException) {
        val fallback = when (step.action) {
            ROUTE -> if (step.value.isBlank()) "https://www.google.com/maps/dir/" else "geo:0,0?q=" + Uri.encode(step.value)
            WEB -> "https://www.google.com/search?q=" + Uri.encode(step.value)
            else -> throw e
        }
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallback)))
    }
}

internal fun assistantTorch(context: Context, enabled: Boolean) {
    val manager = context.getSystemService(CameraManager::class.java) ?: error("Нет камеры")
    val camera = manager.cameraIdList.first { id ->
        val caps = manager.getCameraCharacteristics(id)
        caps.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true &&
            caps.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK
    }
    manager.setTorchMode(camera, enabled)
}
