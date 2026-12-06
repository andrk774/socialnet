package com.socialnet.mobile

import okhttp3.Response

// Rotation is already committed on the server when headers arrive. Persist it
// before reading a body which may be interrupted by a VPN/network transition.
internal fun Response.readSessionBody(saveCookies: (List<String>) -> Unit): String {
    saveCookies(headers("Set-Cookie"))
    return body?.string().orEmpty()
}

internal fun unauthorizedMessage(path: String): String = when (path) {
    "/auth/login" -> "Неверная почта или пароль"
    "/auth/2fa/verify" -> "Код подтверждения неверен или истёк. Попробуйте новый код."
    "/auth/mobile/exchange" -> "Вход через Mango ID не завершён. Повторите вход."
    else -> "Сеанс завершён. Войдите в аккаунт снова."
}
