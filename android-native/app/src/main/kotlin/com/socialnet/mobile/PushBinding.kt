package com.socialnet.mobile

internal fun matchesPushBinding(enabled: Boolean, signedIn: Boolean, binding: String?, user: String?, data: Map<String, String>): Boolean =
    enabled && signedIn && !binding.isNullOrBlank() && !user.isNullOrBlank() &&
        data["kind"] == "socialnet_update" && data["binding"] == binding && data["user_id"] == user
