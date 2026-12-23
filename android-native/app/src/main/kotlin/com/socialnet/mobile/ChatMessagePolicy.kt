package com.socialnet.mobile

import org.json.JSONObject

data class ChatQuote(val id:Long, val author:String="", val snippet:String="", val deleted:Boolean=false)
internal data class ChatReaction(val user:Long, val name:String, val emoji:String)
internal val quickReactions=listOf("❤️","🔥","😂","👍","💩")
internal val legacyReactions=quickReactions+listOf("😮","😢")
internal val chatReactions=quickReactions+listOf(
    "⁉️", "😭", "😡", "👎", "👌", "😁",
    "🤔", "🙏", "😘", "😍", "🎉", "🤡",
    "🤝", "😮", "😢", "😎", "😇", "🐺",
    "😈", "😴", "😜", "🙄", "💔", "😌",
    "👋", "😩", "😥", "😳", "👀", "🌚",
    "💯", "💃", "😯", "✅", "🏆", "🤣",
    "🥳", "🥰", "🤗", "😅", "😬", "🤯",
    "😱", "💪", "👏", "✨", "🌟", "🥹",
    "💖", "🫶", "💋", "😋", "😏", "😑",
    "🤦",
    "😊", "🚀", "⭐", "🫡", "😄", "🥭",
    "🌈", "🎁", "💡", "🐱", "🦋", "🍀",
)
internal fun supportedReactions(advertised: Set<String>):List<String> =
    if (advertised.containsAll(legacyReactions)) chatReactions.filter { it in advertised }
    else legacyReactions
internal fun Line.canQuote() = !encrypted && !deleted && !service && id>0
internal fun Line.canForward() = canQuote() &&
 (body.isNotBlank() || files.isNotEmpty() || photos.isNotEmpty() || media.isNotEmpty())
internal fun List<Line>.canDeleteTogether() = isNotEmpty() && all{it.mine && !it.deleted && !it.service}
internal fun pickedLines(rows:List<Line>, ids:Set<Long>) = rows.filter{!it.deleted && it.id in ids}.sortedBy{it.id}
internal fun forwardBatch(rows:List<Line>, queued:Int):List<Line> {
 val batch=rows.distinctBy{it.id}.sortedBy{it.id}
 require(batch.isNotEmpty() && batch.all{it.canForward()})
 require(queued+batch.size<=100)
 return batch
}
internal fun unreadBoundary(chat:Chat, rows:List<Line>):Long? {
 if(chat.unread<=0)return null
 if(chat.firstUnreadId>0)return chat.firstUnreadId
 // Older servers provide only an unread count. Ignore newer arrivals while paging.
 return rows.asReversed().asSequence()
  .filter{!it.mine && !it.deleted && (chat.latestId==0L || it.id<=chat.latestId)}
  .elementAtOrNull(chat.unread-1)?.id
}
internal fun chatQuote(data:JSONObject?):ChatQuote? {
 val id=data?.optLong("id")?.takeIf{it>0}?:return null
 return if(data.optBoolean("deleted"))ChatQuote(id,deleted=true)
 else ChatQuote(id,data.optString("author"),data.optString("snippet"))
}
internal fun reactionChange(current:String?, tapped:String):String? {
 require(tapped in chatReactions)
 return tapped.takeUnless{it==current}
}
