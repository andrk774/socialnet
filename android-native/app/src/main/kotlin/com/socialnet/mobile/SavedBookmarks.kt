package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import org.json.JSONObject

@Composable
internal fun SavedBookmarks(api: SocialnetApi, refresh: Int, session: MusicSession) {
    var kind by rememberSaveable { mutableStateOf("post") }
    val context=LocalContext.current
    SocialTabs(bookmarkKinds.values.toList(), bookmarkKinds.keys.indexOf(kind)) { kind=bookmarkKinds.keys.elementAt(it) }
    TextButton(onClick={openSection(context,"collections")},modifier=Modifier.padding(horizontal=8.dp)) {
        Icon(Icons.Outlined.CollectionsBookmark,null)
        Text("Мои коллекции",Modifier.padding(start=8.dp))
    }
    key(kind) {
        val page=collectionPage(api,"/bookmarks?kind=$kind&limit=50",refresh)
        CollectionProgress(page)
        val media=page.rows.mapNotNull { it.optJSONObject(kind) }
        LazyColumn(Modifier.fillMaxSize(),verticalArrangement=Arrangement.spacedBy(6.dp)) {
            itemsIndexed(page.rows,key={_,row->row.getLong("id")}) { _,mark ->
                val item=mark.optJSONObject(kind) ?: return@itemsIndexed
                val id=item.getString("id")
                fun remove() {
                    val path="/bookmarks/$kind/"+Uri.encode(id)
                    page.change {
                        api.update(path,JSONObject(),"DELETE")
                        page.rows=page.rows.filterNot { it.optLong("id")==mark.getLong("id") }
                    }
                }
                when (kind) {
                    "post" -> CollectionPost(page,item,::remove)
                    "video" -> Column(Modifier.padding(horizontal=16.dp)) {
                        CollectionVideo(api,item)
                        Row(verticalAlignment=Alignment.CenterVertically) {
                            Text(item.optString("title"),Modifier.weight(1f),maxLines=2,overflow=TextOverflow.Ellipsis)
                            IconButton(onClick=::remove,enabled=!page.busy) { Icon(Icons.Outlined.BookmarkRemove,"Убрать видео из закладок") }
                        }
                    }
                    "track" -> {
                        val active=session.current?.optString("id")==id
                        ListItem(
                            headlineContent={Text(item.optString("title"),maxLines=2,overflow=TextOverflow.Ellipsis)},
                            supportingContent={Text(item.optString("artist"),maxLines=1,overflow=TextOverflow.Ellipsis)},
                            leadingContent={Icon(if(active&&session.playing)Icons.Outlined.PauseCircleOutline else Icons.Outlined.PlayCircleOutline,
                                if(active&&session.playing)"Пауза" else "Слушать",tint=MaterialTheme.colorScheme.primary)},
                            trailingContent={IconButton(onClick=::remove,enabled=!page.busy){Icon(Icons.Outlined.BookmarkRemove,"Убрать трек из закладок")}},
                            modifier=Modifier.clickable {
                                if(active)session.toggle() else session.start(media,media.indexOf(item),source="Закладки")
                            })
                    }
                }
            }
            collectionFooter(page,"Здесь появятся сохранённые материалы.")
        }
    }
}

@Composable
internal fun CollectionVideo(api:SocialnetApi,video:JSONObject) {
    var open by remember { mutableStateOf(false) }
    if (open) VideoDetail(api,video){open=false}
    Box(Modifier.fillMaxWidth().aspectRatio(16f/9f).background(Color.Black,RoundedCornerShape(16.dp))
        .clickable(onClickLabel="Смотреть видео"){open=true},contentAlignment=Alignment.Center) {
        if(video.optString("poster_url").isNotBlank()) RemoteArtwork(api,video.optString("poster_url"),Modifier.fillMaxSize(),fit=true)
        Icon(Icons.Outlined.PlayCircleOutline,"Смотреть видео",Modifier.size(52.dp),tint=Color.White)
    }
}

@Composable
internal fun CollectionPost(page:CollectionPage,initial:JSONObject,remove:(()->Unit)?=null) {
    val context=LocalContext.current
    val api=page.api
    var post by remember(initial){mutableStateOf(initial)}
    val id=post.getLong("id")
    val author=post.optJSONObject("author") ?: JSONObject()
    val group=post.optJSONObject("community")
    val name=group?.optString("name") ?: listOf(author.optString("first_name"),author.optString("last_name"))
        .joinToString(" ").trim().ifBlank{author.optString("username")}
    val marked=remove!=null || post.optBoolean("bookmarked")
    var overlay by remember { mutableStateOf("") }
    if(overlay=="comments")FeedComments(api,post,{overlay=""}) {
        post=JSONObject(post.toString()).put("comments_count",post.optInt("comments_count")+1)
    }
    if(overlay=="likes")PostLikesSheet(api,post,{overlay=""}){post=it}
    val share=rememberPostShare { shared ->
        if (shared==id) page.change {
            val reply=api.update("/posts/$id/share",JSONObject())
            post=JSONObject(post.toString()).put("shares_count",reply.getInt("shares_count"))
        }
    }
    Column(Modifier.fillMaxWidth()) {
        ListItem(
            headlineContent={Text(name,maxLines=1,overflow=TextOverflow.Ellipsis)},
            supportingContent={Text(feedDate(post.optString("created_at")))},
            leadingContent={SocialAvatar(api,(group?:author).optString("avatar_url"),name)},
            trailingContent={IconButton(enabled=!page.busy,onClick={
                if(remove!=null)remove() else page.change {
                    api.update("/bookmarks/post/$id",JSONObject(),if(marked)"DELETE" else "PUT")
                    post=JSONObject(post.toString()).put("bookmarked",!marked)
                }
            }){Icon(if(marked)Icons.Outlined.Bookmark else Icons.Outlined.BookmarkBorder,
                if(marked)"Убрать из закладок" else "В закладки",tint=MaterialTheme.colorScheme.primary)}},
            modifier=Modifier.clickable {
                val target=if(group==null)"u/"+Uri.encode(author.optString("username")) else "c/"+Uri.encode(group.optString("slug"))
                openSection(context,target)
            })
        val text=post.optString("text")
        if(text.isNotBlank())SafeLinkText(text,Modifier.padding(horizontal=16.dp,vertical=8.dp))
        val photos=post.objectItems("photos")
        val videos=post.objectItems("videos")
        if(photos.isNotEmpty()||videos.isNotEmpty())FeedCarousel(api,photos,videos){_,video,_-> CollectionVideo(api,video) }
        FeedPostAttachments(api,post){post=JSONObject(post.toString()).put("poll",it)}
        PostActions(post.optString("created_at"),post.optBoolean("liked_by_me"),post.optInt("likes_count"),
            post.optInt("comments_count"),post.optInt("shares_count"),page.busy,
            onLike={
                if(post.optBoolean("liked_by_me")) overlay="likes"
                else page.change {
                    val response=api.request("/posts/$id/like",JSONObject())
                    post=JSONObject(post.toString()).put("liked_by_me",response.getBoolean("liked_by_me")).put("likes_count",response.getInt("likes_count"))
                }
            },onLikes={overlay="likes"},onComments={overlay="comments"},onShare={share(id)},onOpen={openSection(context,"p/$id")})
        HorizontalDivider()
    }
}
