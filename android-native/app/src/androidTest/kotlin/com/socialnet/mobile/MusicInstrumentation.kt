package com.socialnet.mobile

import android.app.Instrumentation
import android.content.Intent
import androidx.media3.exoplayer.ExoPlayer
import android.os.Bundle
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.json.JSONObject

class MusicInstrumentation:Instrumentation(){
 private var contentTrack=""
 private var chatNotesOnly=false
 private var lyricsOnly=false
 private var liveGifOnly=false
 private var recommendationsOnly=false
 private var refreshOnly=false
 private var designOnly=false
 private var outboxOnly=false
 private var libraryOnly=false
 private var media3Phase=""
 private var notificationSoundOnly=false
 private var catalogArtworkOnly=false
 private var artworkOnly=false
 private var draftsOnly=false
 private var parityOnly=false
 private var generateSticker=false
 private var updateOnly=false
 private var chatVideoOnly=false
 private var autoDiagnosticsOnly=false
 private var eqOnly=false
 private var healthUiOnly=false
 private var notificationUiOnly=false
 private var notificationsOnly=false
 private var diagnosticsOnly=false
 private var spectrumOnly=false
 private var cacheOnly=false
 private var uploadsOnly=false
 private var effectsOnly=false
 private var playlistsOnly=false
 override fun onCreate(arguments:Bundle?){super.onCreate(arguments)
  liveGifOnly=arguments?.getString("livegif")=="true"
  recommendationsOnly=arguments?.getString("recommendationsui")=="true";refreshOnly=arguments?.getString("refreshui")=="true";notificationSoundOnly=arguments?.getString("notificationsound")=="true";catalogArtworkOnly=arguments?.getString("catalogartwork")=="true";eqOnly=arguments?.getString("equalizer")=="true";healthUiOnly=arguments?.getString("healthui")=="true";chatNotesOnly=arguments?.getString("chatnotes")=="true";contentTrack=arguments?.getString("contenttrack").orEmpty();lyricsOnly=arguments?.getString("lyrics")=="true";designOnly=arguments?.getString("design")=="true";outboxOnly=arguments?.getString("outbox")=="true";notificationUiOnly=arguments?.getString("notificationui")=="true";libraryOnly=arguments?.getString("library")=="true";media3Phase=arguments?.getString("media3").orEmpty();artworkOnly=arguments?.getString("artwork")=="true";draftsOnly=arguments?.getString("drafts")=="true";parityOnly=arguments?.getString("parity")=="true";generateSticker=arguments?.getString("stickers")=="true";updateOnly=arguments?.getString("appupdate")=="true";chatVideoOnly=arguments?.getString("chatvideo")=="true";autoDiagnosticsOnly=arguments?.getString("autodiagnostics")=="true";diagnosticsOnly=arguments?.getString("diagnostics")=="true";notificationsOnly=arguments?.getString("notifications")=="true";spectrumOnly=arguments?.getString("spectrum")=="true";cacheOnly=arguments?.getString("cache")=="true";uploadsOnly=arguments?.getString("uploads")=="true";effectsOnly=arguments?.getString("effects")=="true";playlistsOnly=arguments?.getString("playlists")=="true";start()}
 override fun onStart(){
  if(liveGifOnly){
   val result=Bundle()
   try{
    result.putString("stream",verifyLiveGif(targetContext))
    finish(-1,result)
   }catch(e:Throwable){
    result.putString("stream","FAIL LiveGif: "+e.stackTraceToString())
    finish(0,result)
   }
   return
  }
  if(recommendationsOnly){val output=Bundle();try{output.putString("stream",verifySocialDesign(this,recommendationsOnly=true));finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL recommendations UI: "+e.stackTraceToString());finish(0,output)};return};if(refreshOnly){val output=Bundle();try{output.putString("stream",verifySocialDesign(this,true));finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL refresh UI: "+e.stackTraceToString());finish(0,output)};return};if(notificationSoundOnly){val output=Bundle();try{output.putString("stream",verifyNotificationSound(targetContext));finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL notification sound: "+e.stackTraceToString());finish(0,output)};return};if(catalogArtworkOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyCatalogArtwork(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL catalogue artwork: "+e.toString());finish(0,output)};return};if(eqOnly){val b=Bundle();try{b.putString("stream",verifyEqualizer(this));finish(-1,b)}catch(e:Throwable){b.putString("stream",e.stackTraceToString());finish(0,b)};return};if(healthUiOnly){val result=Bundle();try{result.putString("stream",verifyAssistantHealthUI(this));finish(-1,result)}catch(e:Throwable){result.putString("stream","FAIL health UI: "+e.stackTraceToString());finish(0,result)};return};if(chatNotesOnly){val output=Bundle();try{output.putString("stream",verifyChatNotes(this));finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL: "+e.stackTraceToString());finish(0,output)};return};if(lyricsOnly||contentTrack.isNotBlank()){val output=Bundle();try{output.putString("stream",if(lyricsOnly)verifyMusicLyrics(this)else kotlinx.coroutines.runBlocking{probeMusicContent(targetContext,contentTrack)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL: "+e.stackTraceToString());finish(0,output)};return};if(designOnly||outboxOnly){val result=Bundle();try{result.putString("stream",if(designOnly)verifySocialDesign(this)else kotlinx.coroutines.runBlocking{verifyOutboxFailures(targetContext)});finish(-1,result)}catch(e:Throwable){result.putString("stream","FAIL: "+e.stackTraceToString());finish(0,result)};return};if(notificationUiOnly){val result=Bundle();try{result.putString("stream",verifyNotificationUI(this));finish(-1,result)}catch(e:Throwable){result.putString("stream","FAIL notification UI: "+e.stackTraceToString());finish(0,result)};return};if(libraryOnly){val output=Bundle();try{output.putString("stream",verifyMusicLibrary(this));finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};if(media3Phase.isNotEmpty()){val output=Bundle();try{output.putString("stream",verifyMedia3Playback(this,media3Phase));finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL Media3: "+e.stackTraceToString());finish(0,output)};return};if(artworkOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyMusicArtwork(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL artwork: "+e.javaClass.simpleName+": "+e.message);finish(0,output)};return};if(draftsOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyChatDrafts(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL drafts: "+e.stackTraceToString());finish(0,output)};return};if(parityOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyNativeParity(targetContext,generateSticker)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL: "+e.toString());finish(0,output)};return};if(updateOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyAppUpdate(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL app update: "+e.javaClass.simpleName+": "+e.message);finish(0,output)};return};if(chatVideoOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyChatVideo(targetContext,context.assets)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL chat video: "+e.javaClass.simpleName+": "+e.message);finish(0,output)};return};if(autoDiagnosticsOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyAutomaticDiagnostics(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL automatic diagnostics: "+e.javaClass.simpleName);finish(0,output)};return};if(diagnosticsOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyDiagnosticsDelivery(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL diagnostics check: "+e.javaClass.simpleName);finish(0,output)};return};if(notificationsOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyPushDelivery(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream","FAIL notification check: "+e.javaClass.simpleName);finish(0,output)};return};if(spectrumOnly){val output=Bundle();try{output.putString("stream",verifyMusicAnalysis(this));finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};if(cacheOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyAudioCache(targetContext)});finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};if(uploadsOnly){val output=Bundle();try{output.putString("stream",kotlinx.coroutines.runBlocking{verifyMediaUploads(targetContext,context.assets)});finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};if(effectsOnly){val output=Bundle();try{output.putString("stream",verifyStoryEffects());finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};if(playlistsOnly){val output=Bundle();try{val message=kotlinx.coroutines.runBlocking{verifyPlaylists(MobileSync.get(targetContext).api)};output.putString("stream",message);finish(-1,output)}catch(e:Throwable){output.putString("stream",e.stackTraceToString());finish(0,output)};return};val result=Bundle();val files=mutableListOf<File>();var s:MusicSession?=null;var originalFade=0;var code=-1;var resumeKey="";var originalResume:String?=null;var restoredSession:MusicSession?=null
  try{
   startActivitySync(Intent(targetContext,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));Thread.sleep(600)
   runOnMainSync{s=MusicSession.get(targetContext)}
   kotlinx.coroutines.runBlocking{s!!.activate()}
   val owner=s!!.offline?.owner?:error("Signed-in account required");resumeKey="resume-$owner";originalResume=targetContext.getSharedPreferences("music-player",0).getString(resumeKey,null)
   val root=File(targetContext.filesDir,"offline-music/$owner").apply{mkdirs()}
   val rate=8000;val length=rate*8*2;val wav=ByteBuffer.allocate(44+length).order(ByteOrder.LITTLE_ENDIAN)
   wav.put("RIFF".toByteArray());wav.putInt(36+length);wav.put("WAVEfmt ".toByteArray());wav.putInt(16);wav.putShort(1);wav.putShort(1);wav.putInt(rate);wav.putInt(rate*2);wav.putShort(2);wav.putShort(16);wav.put("data".toByteArray());wav.putInt(length)
   // Silent fixtures avoid disturbing the user while exercising actual decoder and output lifecycle.
   val tracks=(1..2).map{n->val id=java.util.UUID.randomUUID().toString();val t=JSONObject().put("id",id).put("title","QA crossfade $n").put("artist","Test").put("url","http://unreachable.invalid/test.wav");val audio=File(root,"$id.audio");val meta=File(root,"$id.json");audio.writeBytes(wav.array());meta.writeText(t.toString());files.add(audio);files.add(meta);t}
   runOnMainSync{originalFade=s!!.crossfade;s!!.changeCrossfade(2);s!!.start(tracks,0)}
   fun waitFor(label:String,condition:()->Boolean){repeat(80){var ok=false;runOnMainSync{ok=condition()};if(ok)return;Thread.sleep(100)};error(label)}
   waitFor("offline playback did not start"){s!!.playing&&s!!.duration>0}
   uiAutomation.executeShellCommand("input keyevent KEYCODE_HOME").close();val before=s!!.elapsed;Thread.sleep(1100)
   check(s!!.playing&&s!!.elapsed>before){"Background playback stopped"}
   uiAutomation.executeShellCommand("input keyevent KEYCODE_SLEEP").close();val screenOffPosition=s!!.elapsed;Thread.sleep(1200);check(s!!.playing&&s!!.elapsed>screenOffPosition){"Screen-off playback stopped"};uiAutomation.executeShellCommand("input keyevent KEYCODE_WAKEUP").close()
   kotlinx.coroutines.runBlocking{MobileSync.get(targetContext).api.request("/clips?limit=1")}
   runOnMainSync{s!!.seek(5500)}
   val incomingField=MusicSession::class.java.getDeclaredField("incoming").apply{isAccessible=true}
   val playerField=MusicSession::class.java.getDeclaredField("player").apply{isAccessible=true}
   waitFor("no overlapping players"){(incomingField.get(s) as? ExoPlayer)?.isPlaying==true&&(playerField.get(s) as? ExoPlayer)?.isPlaying==true}
   runOnMainSync{s!!.pause()};waitFor("both engines must pause"){!(incomingField.get(s) as ExoPlayer).isPlaying&&!(playerField.get(s) as ExoPlayer).isPlaying};runOnMainSync{s!!.resume()}
   waitFor("crossfade did not advance queue"){s!!.index==1&&s!!.playing}
   runOnMainSync{s!!.seekPlayback(s!!.index,1000);check(s!!.elapsed==1000);s!!.sleep(0)}
   runOnMainSync{s!!.pausePlayback();s!!.seekPlayback(s!!.index,1000);s!!.close(preserveResume=true)}
   val constructor=MusicSession::class.java.getDeclaredConstructor(android.content.Context::class.java).apply{isAccessible=true}
   runOnMainSync{restoredSession=constructor.newInstance(targetContext)}
   kotlinx.coroutines.runBlocking{restoredSession!!.activate()}
   waitFor("queue position did not restore"){!restoredSession!!.loading&&restoredSession!!.current?.optString("id")==tracks[1].getString("id")}
   runOnMainSync{check(!restoredSession!!.playing){"Restored queue must stay paused"};check(restoredSession!!.elapsed in 900..1100){"Restored position incorrect"}}
   result.putString("stream","PASS: offline source without network; playback after Home; simultaneous crossfade players; pause/resume both players; promotion and seek; screen-off playback; authenticated clips API; restored queue and position stay paused\n")

  }catch(e:Throwable){result.putString("stream","FAIL: ${e.stackTraceToString()}\n");code=0}finally{runOnMainSync{restoredSession?.close();restoredSession?.let{val field=MusicSession::class.java.getDeclaredField("scope").apply{isAccessible=true};(field.get(it) as kotlinx.coroutines.CoroutineScope).coroutineContext[kotlinx.coroutines.Job]?.cancel()};s?.changeCrossfade(originalFade);s?.close();targetContext.stopService(Intent(targetContext,MusicPlaybackService::class.java))};files.forEach{it.delete()};if(resumeKey.isNotBlank()){val editor=targetContext.getSharedPreferences("music-player",0).edit();if(originalResume==null)editor.remove(resumeKey)else editor.putString(resumeKey,originalResume);editor.commit()}}
  finish(code,result)
 }
}
