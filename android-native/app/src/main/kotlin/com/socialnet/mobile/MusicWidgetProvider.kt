package com.socialnet.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import kotlinx.coroutines.*

internal fun widgetShowsCover(minWidth: Int, compact: Boolean = false) = minWidth >= if (compact) 308 else 250

/** Event-driven updates. Widget controls are immutable, explicit broadcasts to
 * a non-exported receiver, and can only operate on the app's existing queue. */
class MusicWidgetProvider : AppWidgetProvider() {
    companion object {
        private const val PREVIOUS = "com.socialnet.mobile.music.previous"
        private const val NEXT = "com.socialnet.mobile.music.next"
        private const val TOGGLE = "com.socialnet.mobile.music.toggle"
        private const val FLAGS = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        private data class Snapshot(
            val title: String = "", val artist: String = "", val active: Boolean = false,
            val hasTrack: Boolean = false, val bytes: ByteArray? = null
        )
        private var snapshot = Snapshot()
        private var cover: Bitmap? = null
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
        private var decode: Job? = null

        private fun ids(context: Context) = AppWidgetManager.getInstance(context)
            .getAppWidgetIds(ComponentName(context, MusicWidgetProvider::class.java))

        internal fun clear(context: Context) {
            decode?.cancel()
            cover = null
            snapshot = Snapshot()
            render(context, ids(context))
        }

        internal fun publish(context: Context, music: MusicSession, artwork: ByteArray?) {
            val track = music.current
            val next = Snapshot(track?.optString("title").orEmpty().take(200),
                track?.optString("artist").orEmpty().take(200), music.playRequested, track != null,
                artwork.takeIf { track != null })
            if (snapshot == next) return
            val old = snapshot
            snapshot = next
            if (old.bytes !== next.bytes) {
                decode?.cancel()
                cover = null
            }
            val app = context.applicationContext
            val widgets = ids(app)
            if (widgets.isEmpty()) return
            render(app, widgets)
            if (next.bytes != null && old.bytes !== next.bytes) loadCover(app, next.bytes)
        }

        private fun loadCover(context: Context, bytes: ByteArray) {
            decode?.cancel()
            decode = scope.launch {
                val thumbnail = withContext(Dispatchers.Default) {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    val options = BitmapFactory.Options().apply {
                        inSampleSize = artworkSampleSize(bounds.outWidth, bounds.outHeight, 160)
                    }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                }
                if (snapshot.bytes === bytes) {
                    cover = thumbnail
                    render(context, ids(context))
                }
            }
        }

        private fun render(context: Context, widgets: IntArray) {
            if (widgets.isEmpty()) return
            val manager = AppWidgetManager.getInstance(context)
            val open = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java)
                .setAction(MainActivity.OPEN_MUSIC).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP), FLAGS)
            fun control(action: String) = if (snapshot.hasTrack) PendingIntent.getBroadcast(context, 0,
                Intent(context, MusicWidgetProvider::class.java).setAction(action), FLAGS) else open
            for (id in widgets) {
                val options = manager.getAppWidgetOptions(id)
                val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250)
                val compact = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 106) < 100
                val views = RemoteViews(context.packageName,
                    if (compact) R.layout.music_widget_compact else R.layout.music_widget)
                if (compact) views.setViewVisibility(R.id.widget_text, if (width >= 240) View.VISIBLE else View.GONE)
                views.setViewVisibility(R.id.widget_cover, if (widgetShowsCover(width, compact)) View.VISIBLE else View.GONE)
                val image = cover
                if (image != null) views.setImageViewBitmap(R.id.widget_cover, image)
                else views.setImageViewResource(R.id.widget_cover, R.drawable.ic_music_notification)
                views.setTextViewText(R.id.widget_title, snapshot.title.ifBlank { context.getString(R.string.music_widget_name) })
                views.setTextViewText(R.id.widget_artist, if (snapshot.hasTrack) snapshot.artist else context.getString(R.string.music_widget_empty))
                views.setImageViewResource(R.id.widget_toggle,
                    if (snapshot.active) R.drawable.music_widget_pause else R.drawable.music_widget_play)
                views.setContentDescription(R.id.widget_toggle, context.getString(
                    if (snapshot.active) R.string.player_pause else R.string.player_play))
                views.setOnClickPendingIntent(android.R.id.background, open)
                views.setOnClickPendingIntent(R.id.widget_previous, control(PREVIOUS))
                views.setOnClickPendingIntent(R.id.widget_toggle, control(TOGGLE))
                views.setOnClickPendingIntent(R.id.widget_next, control(NEXT))
                manager.updateAppWidget(id, views)
            }
        }
    }

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        render(context, appWidgetIds)
        if (cover == null) snapshot.bytes?.let { loadCover(context.applicationContext, it) }
        if (!snapshot.hasTrack) restore(context, null)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        render(context, intArrayOf(id))
    }

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            PREVIOUS, NEXT, TOGGLE -> restore(context, intent.action)
            else -> super.onReceive(context, intent)
        }
    }

    private fun restore(context: Context, action: String?) {
        val pending = goAsync()
        val app = context.applicationContext
        scope.launch {
            try {
                val music = MusicSession.get(app)
                if (music.current == null) withTimeoutOrNull(7_000) { music.activate() }
                if (music.current == null) { clear(app); return@launch }
                when (action) {
                    PREVIOUS -> music.previous()
                    NEXT -> music.next()
                    TOGGLE -> music.toggle()
                }
                if (!snapshot.hasTrack) publish(app, music, null)
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { clear(app) }
            finally { pending?.finish() }
        }
    }
}
