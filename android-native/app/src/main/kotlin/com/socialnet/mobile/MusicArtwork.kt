package com.socialnet.mobile

import org.json.JSONObject

internal enum class ArtworkVariant { THUMB, LARGE, ORIGINAL }

internal fun selectMusicArtwork(variant:ArtworkVariant,legacy:String,thumb:String,large:String,original:String):String =
 (when(variant){
  ArtworkVariant.THUMB->listOf(thumb,large,original,legacy)
  ArtworkVariant.LARGE->listOf(large,original,legacy,thumb)
  ArtworkVariant.ORIGINAL->listOf(original,large,legacy,thumb)
 }).firstOrNull{it.isNotBlank()&&it!="null"}.orEmpty()

internal fun musicCoverURL(track:JSONObject?,variant:ArtworkVariant):String = selectMusicArtwork(
 variant,track?.optString("cover_url").orEmpty(),track?.optString("cover_thumb_url").orEmpty(),
 track?.optString("cover_large_url").orEmpty(),track?.optString("cover_original_url").orEmpty())

// Keep enough pixels for the actual display; bound allocations for huge originals.
internal fun artworkSampleSize(width:Int,height:Int,target:Int):Int {
 var sample=1
 val side=maxOf(width,height)
 val wanted=target.coerceIn(64,2048)
 while(side/(sample*2)>=wanted)sample*=2
 return sample
}
