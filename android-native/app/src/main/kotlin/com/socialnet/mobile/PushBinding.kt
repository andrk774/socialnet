package com.socialnet.mobile

internal fun matchesPushBinding(enabled: Boolean, signedIn: Boolean, binding: String?, user: String?, data: Map<String, String>, kind: String = "socialnet_update"): Boolean =
    enabled && signedIn && !binding.isNullOrBlank() && !user.isNullOrBlank() &&
        kind in setOf("socialnet_update", "socialnet_call") && data["kind"] == kind && data["binding"] == binding && data["user_id"] == user
