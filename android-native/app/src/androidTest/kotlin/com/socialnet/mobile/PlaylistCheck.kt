package com.socialnet.mobile

import org.json.JSONObject

/** Exercises the same authenticated routes as MusicPlaylists; removes only its own fixture. */
suspend fun verifyPlaylists(api:SocialnetApi):String {
 val owner=api.request("/users/me").getLong("id")
 val track=api.request("/users/$owner/music?limit=1").objectItems().firstOrNull()?:error("A library track is required")
 val name="Android QA ${java.util.UUID.randomUUID()}"
 val id=api.request("/playlists",JSONObject().put("title",name)).getLong("id")
 try {
  check(api.request("/users/$owner/playlists").objectItems().any{it.getLong("id")==id})
  api.update("/playlists/$id",JSONObject().put("title","$name edited"),"PATCH")
  check(api.request("/playlists/$id").getString("title")=="$name edited")
  api.request("/playlists/$id/tracks",JSONObject().put("track_id",track.getString("id")))
  check(api.request("/playlists/$id").objectItems("tracks").single().getString("id")==track.getString("id"))
  api.update("/playlists/$id/tracks/${track.getString("id")}",JSONObject(),"DELETE")
  check(api.request("/playlists/$id").objectItems("tracks").isEmpty())
 } finally { api.update("/playlists/$id",JSONObject(),"DELETE") }
 check(api.request("/users/$owner/playlists").objectItems().none{it.getLong("id")==id})
 return "PASS: playlist create, list, rename, add track, remove track, delete and readback; fixture cleaned"
}
