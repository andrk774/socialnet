package com.socialnet.mobile
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import kotlinx.coroutines.delay
import org.json.JSONObject
import org.json.JSONArray
import java.io.File

suspend fun verifyMediaUploads(context:Context,assets:android.content.res.AssetManager):String {
 val api=MobileSync.get(context).api
 var photoID:String?=null;var videoID:String?=null;var postID:Long?=null
 val picture=File.createTempFile("qa-upload-",".png",context.cacheDir)
 val movie=File.createTempFile("qa-upload-",".mp4",context.cacheDir)
 val log=StringBuilder();val cleanup=mutableListOf<String>()
 try{
  val b=Bitmap.createBitmap(64,96,Bitmap.Config.ARGB_8888);b.eraseColor(Color.rgb(38,136,235));picture.outputStream().use{b.compress(Bitmap.CompressFormat.PNG,100,it)};b.recycle()
  assets.open("upload-check.mp4").use{input->movie.outputStream().use{input.copyTo(it)}}
  val me=api.request("/users/me").getLong("id")
  var percent=0
  val photo=api.uploadFile("/media",picture,"image/png","QA upload check"){percent=it};photoID=photo.getString("id");check(percent==100)
  check(api.request("/photos").objectItems().any{it.optString("id")==photoID}){"Uploaded photo missing from library"}
  check(api.download(api.mediaPath(photo.getString("url"))).isNotEmpty());log.append("PASS photo upload, progress, library, authorized download.\n")
  var video=api.uploadFile("/videos",movie,"video/mp4","QA upload check"){percent=it};videoID=video.getString("id")
  repeat(40){if(video.optString("status")=="processing"){delay(1500);video=api.request("/videos/$videoID")}}
  check(video.optString("status")=="ready"){"Video status: ${video.optString("status")}"}
  check(api.request("/users/$me/videos?limit=50").objectItems().any{it.optString("id")==videoID})
  check(api.download(api.mediaPath(video.getString("mp4_url"))).isNotEmpty());log.append("PASS video upload, transcode, library, authorized MP4 download.\n")
  // Only-me audience prevents a temporary QA clip appearing for other users.
  val post=api.request("/posts",JSONObject().put("text","QA private clip check").put("audience","only_me").put("video_ids",JSONArray().put(videoID)))
  postID=post.getLong("id");check(api.request("/clips?limit=50").objectItems().any{it.optLong("id")==postID}){"Private clip missing from own clips feed"}
  log.append("PASS private clip creation and own clips feed.\n")
 }catch(e:ApiFailure){log.append("BLOCKED HTTP ${e.status}: ${e.message}\n")}finally{
  postID?.let{try{api.update("/posts/$it",JSONObject(),"DELETE")}catch(e:Exception){cleanup.add("post $it: ${e.message}")}}
  videoID?.let{try{api.update("/videos/$it",JSONObject(),"DELETE")}catch(e:Exception){cleanup.add("video $it: ${e.message}")}}
  photoID?.let{try{api.update("/media/$it",JSONObject(),"DELETE")}catch(e:Exception){cleanup.add("photo $it: ${e.message}")}}
  picture.delete();movie.delete()
 }
 check(cleanup.isEmpty()){cleanup.joinToString("\n")}
 log.append("Cleanup completed for all successfully created fixture IDs.\n")
 return log.toString()
}
