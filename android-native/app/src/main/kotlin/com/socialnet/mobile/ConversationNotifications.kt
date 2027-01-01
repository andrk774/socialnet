package com.socialnet.mobile

import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.app.RemoteInput
import androidx.core.graphics.drawable.IconCompat
import androidx.work.*
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.UUID

/** Message content is fetched with the current session, never trusted from push data. */
internal object ConversationNotifications {
    const val REPLY = "socialnet-reply"
    const val READ = "socialnet-read"
    internal const val MESSAGE_ID = "socialnet.message_id"
    private val refreshLock = Mutex()
    private val displayLock = Any()
    private var epoch = 0L
    private fun tag(owner: Long, chat: Long) = "socialnet-chat-$owner-$chat"
    fun configure(c: Context, owner: Long, chat: Long, before: ChatPreferences, after: ChatPreferences) = synchronized(displayLock) {
        after.save(c, owner, chat)
        if (before.alerts != after.alerts || before.preview != after.preview) {
            c.getSystemService(NotificationManager::class.java).cancel(tag(owner, chat), 1)
        }
    }
    fun clear(c: Context) = synchronized(displayLock) {
        epoch++
        val manager = c.getSystemService(NotificationManager::class.java)
        manager.activeNotifications.filter { it.tag?.startsWith("socialnet-chat-") == true }.forEach { manager.cancel(it.tag, it.id) }
    }
    fun settingsAllow(settings: JSONObject): Boolean {
        if (!settings.optBoolean("push_enabled", true)) return false
        if (!settings.isNull("quiet_start") && !settings.isNull("quiet_end")) {
            val now = ZonedDateTime.now(runCatching { ZoneId.of(settings.optString("timezone", "UTC")) }.getOrDefault(ZoneId.of("UTC")))
            if (quietMinute(now.hour * 60 + now.minute, settings.getInt("quiet_start"), settings.getInt("quiet_end"))) return false
        }
        return true
    }
    suspend fun refresh(c: Context, owner: Long, initialSilent: Boolean, valid: () -> Boolean): Int = refreshLock.withLock {
        val sync = MobileSync.get(c); val api = sync.api
        val ticket = synchronized(displayLock) { epoch }
        if (!valid() || !api.hasSession() || !NotificationSetup.allowed(c)) return@withLock 0
        val settings = api.request("/users/me/notification-settings", allowOffline = false).getJSONObject("settings")
        if (!settingsAllow(settings)) return@withLock 0
        val muted = settings.optJSONArray("muted_types")
        if ((0 until (muted?.length() ?: 0)).any { muted!!.optString(it) == "message" }) return@withLock 0
        val conversations = api.request("/conversations?limit=50", allowOffline = false).objectItems()
        val prefs = BackgroundNotifications.preferences(c)
        val key = "chats-${BuildConfig.SERVER_URL.hashCode()}-$owner"
        val baseline = if (prefs.contains(key)) prefs.getLong(key, 0) else null
        var newest = baseline ?: 0L
        var posted = 0
        for (chat in conversations) {
            val message = chat.optJSONObject("last_message") ?: continue
            val id = message.optLong("id"); newest = maxOf(newest, id)
            if (chat.optInt("unread") <= 0 || ChatPreferences.read(c, owner, chat.getLong("id")).alerts == ChatAlerts.OFF) {
                synchronized(displayLock) { if (epoch == ticket && valid()) c.getSystemService(NotificationManager::class.java).cancel(tag(owner, chat.getLong("id")), 1) }
                continue
            }
            if (message.optLong("sender_id") == owner) continue
            if ((baseline == null && initialSilent) || id <= (baseline ?: 0)) continue
            // Do not put encrypted message content or keys into Android's notification store.
            val body = if (message.optBoolean("encrypted")) "Зашифрованное сообщение" else message.optString("body").ifBlank { "Новое вложение" }.take(4000)
            val peer = chat.optJSONObject("peer")
            val name = peer?.let { "${it.optString("first_name")} ${it.optString("last_name")}".trim() }.orEmpty().ifBlank { chat.optString("title").ifBlank { "Собеседник" } }
            var icon: IconCompat? = null
            val avatar = peer?.optString("avatar_url").orEmpty()
            if (avatar.isNotBlank() && avatar != "null") try {
                val bytes = api.download(api.mediaPath(avatar))
                icon = withContext(Dispatchers.IO) {
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
                    val options = BitmapFactory.Options().apply { inSampleSize = (maxOf(bounds.outWidth, bounds.outHeight) / 128).coerceAtLeast(1) }
                    BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)?.let(IconCompat::createWithBitmap)
                }
            } catch (e: CancellationException) { throw e } catch (_: Exception) { /* Name remains usable if an avatar cannot be downloaded. */ }
            if (!api.hasSession() || api.request("/users/me", allowOffline = false).getLong("id") != owner) return@withLock posted
            synchronized(displayLock) {
                if (epoch == ticket && valid() && api.hasSession()) {
                    val options = ChatPreferences.read(c, owner, chat.getLong("id"))
                    if (options.alerts == ChatAlerts.OFF) return@synchronized
                    val notification = build(c, owner, chat.getLong("id"), id, name, body, icon,
                        runCatching { Instant.parse(message.getString("created_at")).toEpochMilli() }.getOrDefault(System.currentTimeMillis()),
                        chat.optString("title"), peer == null, !message.optBoolean("encrypted"), options)
                    c.getSystemService(NotificationManager::class.java).notify(tag(owner, chat.getLong("id")), 1, notification)
                    posted++
                }
            }
        }
        synchronized(displayLock) { if (epoch == ticket && valid()) check(prefs.edit().putLong(key, newest).commit()) }
        posted
    }
    internal fun build(c: Context, owner: Long, chat: Long, message: Long, name: String, body: String,
        avatar: IconCompat? = null, time: Long = System.currentTimeMillis(), title: String = "", group: Boolean = false, reply: Boolean = true, options: ChatPreferences = ChatPreferences()): android.app.Notification {
        val channel = NotificationSounds.channel(c)
        val route = Uri.parse("socialnet://notification/$owner/$chat")
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).setAction(MainActivity.OPEN_CONVERSATION)
            .setData(route).putExtra("owner", owner).putExtra("conversation", chat), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val sender = if (options.preview) name else "SocialNet"
        val content = if (options.preview) body else "Новое сообщение"
        val person = Person.Builder().setName(sender).setKey("chat-$chat").setIcon(avatar.takeIf { options.preview }).build()
        val style = NotificationCompat.MessagingStyle(Person.Builder().setName("Вы").build()).setGroupConversation(group)
            .addMessage(content, time, person)
        if (group && options.preview) style.setConversationTitle(title.ifBlank { name })
        val builder = NotificationCompat.Builder(c, channel.id).setSmallIcon(R.drawable.ic_notification_message)
            .setContentTitle(sender).setContentText(content).setStyle(style).setContentIntent(open).setAutoCancel(true)
            .setWhen(time).setShowWhen(true).setColor(android.graphics.Color.rgb(0, 119, 255))
            .addExtras(android.os.Bundle().apply { putLong(MESSAGE_ID, message) })
            .setCategory(NotificationCompat.CATEGORY_MESSAGE).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(NotificationCompat.Builder(c, channel.id).setSmallIcon(R.drawable.ic_notification_message)
                .setContentTitle("socialnet").setContentText("Новое сообщение").build())
        if (options.alerts == ChatAlerts.SILENT) builder.setSilent(true)
        if (reply && options.preview) {
            val nonce = UUID.nameUUIDFromBytes("${BuildConfig.SERVER_URL}:$owner:$chat:$message".toByteArray()).toString()
            val intent = Intent(c, ConversationReplyReceiver::class.java).setAction(REPLY).setData(route.buildUpon().appendPath(message.toString()).build())
                .putExtra("owner", owner).putExtra("conversation", chat).putExtra("reply_id", nonce)
            val flags = PendingIntent.FLAG_UPDATE_CURRENT or (if (android.os.Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
            val pending = PendingIntent.getBroadcast(c, 0, intent, flags)
            builder.addAction(NotificationCompat.Action.Builder(android.R.drawable.ic_menu_send, "Ответить", pending)
                .addRemoteInput(RemoteInput.Builder(REPLY).setLabel("Сообщение").build())
                .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).build())
            if (message > 0) {
                val readIntent = Intent(c, ConversationReadReceiver::class.java).setAction(READ)
                    .setData(route.buildUpon().appendPath(message.toString()).build())
                    .putExtra("owner", owner).putExtra("conversation", chat).putExtra("message", message)
                val readPending = PendingIntent.getBroadcast(c, 0, readIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
                builder.addAction(NotificationCompat.Action.Builder(android.R.drawable.ic_menu_view, "Прочитано", readPending)
                    .setSemanticAction(NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build())
            }
        }
        return builder.build()
    }
    suspend fun markRead(c: Context, owner: Long, chat: Long, message: Long) {
        val ticket = synchronized(displayLock) { epoch }
        val api = MobileSync.get(c).api
        if (!api.hasSession() || !api.markReadFromNotification(owner, chat, message)) return
        synchronized(displayLock) {
            if (epoch != ticket) return
            val manager = c.getSystemService(NotificationManager::class.java)
            // A newer message may have replaced the notification while the request was in flight.
            manager.activeNotifications.firstOrNull { it.tag == tag(owner, chat) && it.id == 1 }
                ?.takeIf { it.notification.extras.getLong(MESSAGE_ID) == message }
                ?.let { manager.cancel(it.tag, it.id) }
        }
    }
    suspend fun reply(c: Context, owner: Long, chat: Long, id: String, body: String) {
        val ticket = synchronized(displayLock) { epoch }
        val sync = MobileSync.get(c)
        check(sync.api.hasSession()) { "Войдите в аккаунт" }
        sync.enqueueNotificationReply(owner, chat, id, body)
        synchronized(displayLock) {
            val options = ChatPreferences.read(c, owner, chat)
            if (epoch == ticket && sync.api.hasSession() && options.alerts != ChatAlerts.OFF && options.preview)
                c.getSystemService(NotificationManager::class.java).notify(tag(owner, chat), 1,
                    build(c, owner, chat, 0, "socialnet", "Ответ добавлен в очередь отправки", reply = false, options = options))
        }
    }
}

class ConversationReplyReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ConversationNotifications.REPLY) return
        val body = RemoteInput.getResultsFromIntent(intent)?.getCharSequence(ConversationNotifications.REPLY)?.toString() ?: return
        val owner = intent.getLongExtra("owner", 0); val chat = intent.getLongExtra("conversation", 0)
        val id = intent.getStringExtra("reply_id") ?: return
        if (owner <= 0 || chat <= 0 || body.isBlank() || body.length > 4000) return
        val pending = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try { ConversationNotifications.reply(context.applicationContext, owner, chat, id, body) }
            catch (_: Exception) { /* Keep the original notification/action so the user can open the conversation. */ }
            finally { pending.finish() }
        }
    }
}

class ConversationReadReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ConversationNotifications.READ) return
        val owner = intent.getLongExtra("owner", 0)
        val chat = intent.getLongExtra("conversation", 0)
        val message = intent.getLongExtra("message", 0)
        if (owner <= 0 || chat <= 0 || message <= 0) return
        val pending = goAsync()
        CoroutineScope(SupervisorJob() + Dispatchers.IO).launch {
            try { ConversationNotifications.markRead(context.applicationContext, owner, chat, message) }
            catch (_: Exception) { /* Keep the notification available if the server could not acknowledge it. */ }
            finally { pending.finish() }
        }
    }
}

class ConversationPushWorker(c: Context, p: WorkerParameters) : CoroutineWorker(c, p) {
    override suspend fun doWork(): Result {
        val c = applicationContext; val p = FirebasePush.prefs(c)
        val binding = inputData.getString("binding"); val owner = inputData.getLong("owner", 0)
        fun valid() = owner > 0 && FirebasePush.enabled(c) && p.getString("binding", null) == binding && p.getString("user", null) == owner.toString()
        if (!valid()) return Result.success()
        return try {
            val api = MobileSync.get(c).api
            if (!api.hasSession() || api.request("/users/me", allowOffline = false).getLong("id") != owner) return Result.success()
            val settings = api.request("/users/me/notification-settings", allowOffline = false).getJSONObject("settings")
            if (!ConversationNotifications.settingsAllow(settings)) return Result.success()
            ConversationNotifications.refresh(c, owner, false, ::valid)
            val rows = api.request("/notifications?limit=50", allowOffline = false).objectItems()
            val prefs = BackgroundNotifications.preferences(c)
            val key = "last-${BuildConfig.SERVER_URL.hashCode()}-$owner"
            val muted = settings.optJSONArray("muted_types")
            val types = (0 until (muted?.length() ?: 0)).map { muted!!.getString(it) }.toSet()
            val update = notificationDecision(rows.map { it.deviceNotification(c, owner) },
                if (prefs.contains(key)) prefs.getLong(key, 0) else null, types)
            if (valid() && api.hasSession() && api.request("/users/me", allowOffline = false).getLong("id") == owner) {
                if (update.alert && NotificationSetup.allowed(c)) BackgroundNotifications.notify(c)
                prefs.edit().putLong(key, update.newest).apply()
            }
            Result.success()
        } catch (e: CancellationException) { throw e }
        catch (e: ApiFailure) { if (e.status in listOf(401, 403)) Result.success() else Result.retry() }
        catch (_: Exception) { Result.retry() }
    }
}
