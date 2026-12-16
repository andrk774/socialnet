package com.socialnet.mobile

import okhttp3.Response

// Rotation is already committed on the server when headers arrive. Persist it
// before reading a body which may be interrupted by a VPN/network transition.
internal fun Response.readSessionBody(saveCookies: (List<String>) -> Unit): String {
    saveCookies(headers("Set-Cookie"))
    return body?.string().orEmpty()
}

internal fun unauthorizedMessage(path: String): String = when (path) {
    "/auth/login" -> "Неверное имя пользователя, почта или пароль"
    "/auth/2fa/verify" -> "Код подтверждения неверен или истёк. Попробуйте новый код."
    "/auth/mobile/exchange" -> "Вход через Mango ID не завершён. Повторите вход."
    else -> "Сеанс завершён. Войдите в аккаунт снова."
}

// Show only local copy for known validation fields, never arbitrary server text.
internal fun authError(path: String, status: Int, code: String, fields: Set<String>): String? {
    if (path == "/auth/login" && status == 403 && code == "banned")
        return "Аккаунт заблокирован. Обратитесь в службу поддержки."
    if (path != "/auth/register") return null
    return when (status) {
        409 -> when {
            code == "legal_changed" -> "Документы обновились. Ознакомьтесь с новой редакцией и подтвердите согласие."
            "username" in fields -> "Это имя пользователя занято. Выберите другое."
            "email" in fields -> "Эта почта уже зарегистрирована. Войдите или восстановите пароль."
            else -> "Не удалось создать аккаунт. Проверьте имя пользователя и почту."
        }
        422 -> when {
            "username" in fields -> "Введите от 3 до 32 латинских букв, цифр или знаков _."
            "email" in fields -> "Проверьте адрес электронной почты."
            "password" in fields -> "Пароль должен содержать от 8 до 128 символов."
            else -> "Проверьте данные регистрации и отметьте все обязательные согласия."
        }
        else -> null
    }
}
