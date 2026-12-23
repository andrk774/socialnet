package com.socialnet.mobile

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** Launcher receives aggregate counts only when explicitly enabled. No names, text or account IDs. */
abstract class SocialWidget(private val destination: String, private val title: Int, private val icon: Int) : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        render(context, manager, ids, null)
    }

    fun update(context: Context, count: Int? = null) {
        // A launcher or widget host may be unavailable on this device.
        runCatching {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val ids = manager.getAppWidgetIds(ComponentName(context, javaClass))
            if (ids.isNotEmpty()) render(context, manager, ids, count)
        }
    }

    private fun render(context: Context, manager: AppWidgetManager, ids: IntArray, count: Int?) {
        val intent = Intent(context, MainActivity::class.java).setAction(OPEN_DESTINATION)
            .putExtra("destination", destination)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        val open = PendingIntent.getActivity(context, title, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val views = RemoteViews(context.packageName, R.layout.social_widget)
        views.setImageViewResource(R.id.quick_icon, icon)
        views.setTextViewText(R.id.quick_label, context.getString(title))
        val show = context.getSharedPreferences("widgets", Context.MODE_PRIVATE).getBoolean("counts", false)
        views.setTextViewText(R.id.quick_status, when {
            count == null || !show || AppLock.enabled(context) -> "SocialNet"
            destination == "Друзья" -> "Всего · $count"
            else -> "Новых · $count"
        })
        views.setOnClickPendingIntent(R.id.social_widget, open)
        manager.updateAppWidget(ids, views)
    }

    companion object {
        fun reset(context: Context) {
            listOf(MessagesWidget(), FriendsWidget(), UpdatesWidget()).forEach { it.update(context) }
        }
    }
}

class MessagesWidget : SocialWidget("Чаты", R.string.quick_messages, R.drawable.quick_messages)
class FriendsWidget : SocialWidget("Друзья", R.string.quick_friends, R.drawable.quick_friends)
class UpdatesWidget : SocialWidget("Уведомления", R.string.quick_updates, R.drawable.quick_updates)
