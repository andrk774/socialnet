package com.socialnet.mobile

import android.content.Context
import android.content.ContextWrapper
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import okhttp3.MediaType.Companion.toMediaType
import okio.Buffer
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.util.UUID

/** Real encrypted disk queue; local interceptor simulates the server and failures. */
internal suspend fun verifyOutboxFailures(base: Context): String {
    check(!MobileSync.get(base).api.hasSession()) { "Use a signed-out QA emulator" }
    val name = "qa-outbox-" + UUID.randomUUID()
    val root = File(base.cacheDir, name).apply { mkdirs() }
    val preferences = mutableSetOf<String>()
    val context = object : ContextWrapper(base) {
        override fun getFilesDir() = File(root, "files").apply { mkdirs() }
        override fun getCacheDir() = File(root, "cache").apply { mkdirs() }
        override fun getSharedPreferences(key: String, mode: Int) = base.getSharedPreferences("$name-$key", mode).also { preferences.add("$name-$key") }
    }
    val constructor = MobileSync::class.java.getDeclaredConstructor(Context::class.java).apply { isAccessible = true }
    val active = MobileSync::class.java.getDeclaredField("active").apply { isAccessible = true }
    val write = MobileSync::class.java.getDeclaredMethod("write", String::class.java, JSONObject::class.java).apply { isAccessible = true }
    var mode = "ok"
    var owner = 42L
    val accepted = mutableSetOf<String>()
    val attempts = mutableListOf<String>()
    var historyPages = 0
    val nextFile = File(context.filesDir, "mobile-sync/account-42.new")
    val client = OkHttpClient.Builder().addInterceptor { chain ->
        val request = chain.request()
        val path = request.url.encodedPath.removePrefix("/api/v1")
        var status = 200
        val body = when {
            path == "/users/me" -> {
                if (mode == "identity-offline") throw IOException("Fixture offline")
                """{"id":$owner}"""
            }
            path == "/auth/refresh" -> { status = 401; "{}" }
            path == "/conversations/99/messages" && request.method == "GET" -> {
                historyPages++
                val before = if(mode=="cursor-loop")161 else request.url.queryParameter("before")?.toInt() ?: 161
                val first = (before-50).coerceAtLeast(1)
                JSONObject().put("items",org.json.JSONArray((first until before).map{JSONObject().put("id",it).put("body","message $it")}))
                    .put("next_cursor",if(first>1)first else JSONObject.NULL).toString()
            }
            path.endsWith("/messages") -> {
                val buffer = Buffer(); request.body!!.writeTo(buffer)
                val id = JSONObject(buffer.readUtf8()).getString("client_id")
                attempts.add(id)
                when (mode) {
                    "lost-response" -> { accepted.add(id); mode = "ok"; throw IOException("Response lost after server commit") }
                    "expired" -> { status = 401; "{}" }
                    "forbidden" -> { status = 403; "{}" }
                    "limited" -> { status = 429; "{}" }
                    "cancelled" -> throw CancellationException("Fixture cancellation")
                    "disk-full" -> { accepted.add(id); check(nextFile.mkdir()); mode = "ok"; """{"id":91}""" }
                    else -> { accepted.add(id); """{"id":91}""" }
                }
            }
            else -> error("Unexpected fixture URL: $path")
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("Fixture")
            .body(body.toResponseBody("application/json".toMediaType())).build()
    }.build()
    fun configure(sync: MobileSync): MobileSync {
        fun field(name: String, value: Any) = SocialnetApi::class.java.getDeclaredField(name).apply { isAccessible = true }.set(sync.api, value)
        field("token", "local-fixture"); field("cookie", "local-fixture")
        field("routedClient", client); field("clientKey", sync.api.connectionKey())
        return sync
    }
    fun reopen() = configure(constructor.newInstance(context))
    suspend fun pending(sync: MobileSync) = sync.cached().objectItems("queue")
    try {
        var sync = reopen(); active.setLong(sync, 42); write.invoke(sync, "active", JSONObject().put("id", 42))
        val history=refreshChatWindow(sync.api,99,80)
        check(history.objectItems().map{it.getInt("id")}.sorted()==(61..160).toList()&&historyPages==2) { "Reconnect left a message gap" }
        mode="cursor-loop";check(runCatching{refreshChatWindow(sync.api,99,1)}.isFailure);mode="ok"
        sync.enqueue(10, "first", null); sync.enqueue(10, "second", null); sync.enqueue(20, "other chat", null)
        val ids = pending(sync).map { it.getString("id") }
        mode = "lost-response"
        check(runCatching { sync.flush() }.exceptionOrNull() is IOException)
        sync = reopen()
        check(pending(sync).map { it.getString("id") } == ids) { "Queue or client IDs lost after restart" }
        sync.retry(ids.first())
        coroutineScope { val a = async { sync.flush() }; val b = async { sync.flush() }; a.await(); b.await() }
        check(pending(sync).isEmpty()); check(accepted == ids.toSet())
        check(attempts.count { it == ids.first() } == 2 && attempts.count { it == ids[1] } == 1) { "Concurrent drain duplicated work" }

        sync.enqueue(10, "expired session", null)
        val sessionId = pending(sync).single().getString("id")
        mode = "expired"; check(runCatching { sync.flush() }.exceptionOrNull() is ApiFailure)
        val paused = pending(sync).single()
        check(paused.getString("id") == sessionId && paused.getInt("attempt") == 0 && paused.getString("status") == "pending")
        mode = "ok"; configure(sync); sync.flush(); check(pending(sync).isEmpty())

        sync.enqueue(10, "forbidden", null); sync.enqueue(10, "must wait", null)
        val blocked = pending(sync).map { it.getString("id") }
        val before = attempts.size
        mode = "forbidden"; sync.flush()
        check(pending(sync).first().getString("status") == "failed")
        check(attempts.size == before + 1) { "Same-chat order was violated" }
        mode = "ok"; sync.retry(blocked.first()); sync.flush(); check(pending(sync).isEmpty())

        sync.enqueue(10, "rate limited", null); mode = "limited"; sync.flush()
        val delayed = pending(sync).single(); check(delayed.getString("status") == "pending" && delayed.getLong("next") > System.currentTimeMillis())
        val sent = attempts.size; sync.flush(); check(attempts.size == sent) { "Backoff ignored" }
        mode = "ok"; sync.retry(delayed.getString("id")); sync.flush()

        sync.enqueue(10, "account bound", null); val accountId = pending(sync).single().getString("id")
        owner = 43; val beforeOwnerCheck = attempts.size
        check(runCatching { sync.flush() }.isFailure); check(attempts.size == beforeOwnerCheck)
        owner = 42
        // Seed an identity cache, then ensure queue ownership cannot be verified offline.
        context.getSharedPreferences("session", Context.MODE_PRIVATE).edit().putString("refresh", "local-fixture").commit()
        sync.api.request("/users/me")
        check(sync.api.screenCache.read("api:/users/me") != null) { "Identity cache fixture was not persisted" }
        mode = "identity-offline"
        check(runCatching { sync.flush() }.exceptionOrNull() is IOException)
        check(attempts.size == beforeOwnerCheck && pending(sync).single().getString("id") == accountId)
        mode = "ok"; sync.flush()

        sync.enqueue(10, "ack disk failure", null); val diskId = pending(sync).single().getString("id")
        mode = "disk-full"; check(runCatching { sync.flush() }.isFailure)
        check(nextFile.isDirectory && nextFile.delete())
        sync = reopen(); check(pending(sync).single().getString("id") == diskId)
        sync.flush(); check(pending(sync).isEmpty()); check(attempts.count { it == diskId } == 2)

        sync.saveDraft(42,10,JSONObject().put("body","Keep this draft"))
        val replyId=UUID.randomUUID().toString()
        sync.enqueueNotificationReply(42,10,replyId,"Notification reply")
        sync.enqueueNotificationReply(42,10,replyId,"Notification reply")
        check(pending(sync).size==1 && sync.cached().getJSONObject("drafts").getJSONObject("10").getString("body")=="Keep this draft")
        sync=reopen();sync.enqueueNotificationReply(42,10,replyId,"Notification reply");check(pending(sync).size==1)
        check(runCatching{sync.enqueueNotificationReply(43,10,UUID.randomUUID().toString(),"Wrong owner")}.isFailure)
        check(runCatching{sync.enqueueNotificationReply(42,10,UUID.randomUUID().toString(),"x".repeat(4001))}.isFailure)
        sync.flush();check(pending(sync).isEmpty());sync.enqueueNotificationReply(42,10,replyId,"Notification reply");check(pending(sync).isEmpty())
        check(attempts.count{it==replyId}==1)

        sync.enqueue(10, "cancelled", null); mode = "cancelled"
        check(runCatching { sync.flush() }.exceptionOrNull() is CancellationException)
        check(pending(sync).single().getInt("attempt") == 0)
        return "PASS: reconnect, lost ACK/restart/idempotent retry, concurrent drains, expired session, denial/ordering, backoff, account mismatch/offline identity rejection, disk failure, cancellation; notification reply preserves draft, rejects wrong owner/oversized body, deduplicates before and after restart/ACK. No server contacted."
    } finally {
        client.connectionPool.evictAll()
        check(root.canonicalPath.startsWith(base.cacheDir.canonicalPath + File.separator))
        root.deleteRecursively(); preferences.forEach { base.deleteSharedPreferences(it) }
    }
}
