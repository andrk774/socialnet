package com.socialnet.mobile

import android.app.Activity
import android.app.PictureInPictureParams
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Bundle
import android.util.Rational
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import com.socialnet.mobile.theme.MangoTheme
import org.json.JSONObject

/** A separate window keeps the feed, account data and navigation out of system PiP. */
class VideoPlayerActivity : ProtectedActivity() {
    private var pip by mutableStateOf(false)
    private var position = 0
    private var expanded = false
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val video = intent.getStringExtra("video")?.let(::JSONObject) ?: run { finish(); return }
        position = savedInstanceState?.getInt("position") ?: intent.getIntExtra("position", 0)
        expanded = intent.getBooleanExtra("expanded", false)
        pip = isInPictureInPictureMode
        val supported = packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
        val sync = MobileSync.get(this)
        val api = sync.api
        enableEdgeToEdge()
        setContent {
            MangoTheme {
                ProtectedContent {
                    if (api !== sync.api || !api.hasSession()) {
                        LaunchedEffect(Unit) { finish() }
                    } else VideoViewer(api, video, position, expanded, pip, supported, ::enterPip,
                        onPosition = { position = it },
                        onClose = {
                            setResult(Activity.RESULT_OK, Intent().putExtra("position", position))
                            finish()
                        })
                }
            }
        }
    }
    private fun enterPip(ratio: Float) {
        val aspect = Rational((ratio.coerceIn(.42f, 2.38f) * 1000).toInt(), 1000)
        val entered = runCatching {
            enterPictureInPictureMode(PictureInPictureParams.Builder().setAspectRatio(aspect).build())
        }.getOrDefault(false)
        if (!entered) Toast.makeText(this, "Разрешите режим «Картинка в картинке» в настройках Android", Toast.LENGTH_LONG).show()
    }
    override fun onPictureInPictureModeChanged(isInPictureInPictureMode: Boolean, newConfig: Configuration) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig)
        pip = isInPictureInPictureMode
    }
    override fun onSaveInstanceState(outState: Bundle) {
        outState.putInt("position", position)
        super.onSaveInstanceState(outState)
    }
}

@Composable
fun VideoDetail(
    api: SocialnetApi, video: JSONObject, initialPosition: Int = 0,
    initialExpanded: Boolean = false, onPosition: (Int) -> Unit = {}, onClose: () -> Unit,
) {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        if (result.resultCode == Activity.RESULT_OK) onPosition(result.data?.getIntExtra("position", initialPosition) ?: initialPosition)
        onClose()
    }
    var started by rememberSaveable(video.optString("id")) { mutableStateOf(false) }
    LaunchedEffect(api, video) {
        if (started) return@LaunchedEffect
        started = true
        val data = JSONObject()
        for (key in listOf("id", "mp4_url", "hls_url", "poster_url", "description", "title", "created_at", "author")) {
            if (!video.isNull(key)) data.put(key, video.optString(key).take(16_384))
        }
        data.put("duration_sec", video.optInt("duration_sec"))
        launcher.launch(Intent(context, VideoPlayerActivity::class.java).putExtra("video", data.toString())
            .putExtra("position", initialPosition).putExtra("expanded", initialExpanded))
    }
}
