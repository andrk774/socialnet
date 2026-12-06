package com.socialnet.mobile

import android.content.Context
import android.graphics.BitmapFactory

internal suspend fun verifyMusicArtwork(context:Context):String {
 val api=MobileSync.get(context).api
 val t=api.request("/tracks/b8a0155f-f2ec-402e-a199-9c62f26703b6")
 val expected=listOf(ArtworkVariant.THUMB to 320,ArtworkVariant.LARGE to 1600,ArtworkVariant.ORIGINAL to 2000)
 val dimensions=expected.map{(variant,size)->
  val bytes=api.download(api.mediaPath(musicCoverURL(t,variant)))
  val options=BitmapFactory.Options().apply{inJustDecodeBounds=true}
  BitmapFactory.decodeByteArray(bytes,0,bytes.size,options)
  check(options.outWidth==size&&options.outHeight==size){"Unexpected $variant image dimensions: ${options.outWidth}x${options.outHeight}"}
  "$variant=${options.outWidth}x${options.outHeight}"
 }
 return "PASS: authenticated track metadata and cover loading on Galaxy: "+dimensions.joinToString()
}
