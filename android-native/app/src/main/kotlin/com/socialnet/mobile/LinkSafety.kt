package com.socialnet.mobile

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

data class LinkSafetyResult(val url:String="",val host:String="",val blocked:Boolean=true,val reasons:List<String>)

// No network calls or DNS. Keep cases aligned with web/e2e/link-safety-cases.json.
fun checkExternalLink(raw:String):LinkSafetyResult {
 fun blocked(reason:String)=LinkSafetyResult(reasons=listOf(reason))
 if(raw.isEmpty()||raw.length>8192||raw.any{it.isWhitespace()||it=='\\'||it.code<32||it.code==127||it.code in 0x200b..0x200f||it.code in 0x202a..0x202e||it.code in 0x2066..0x2069})return blocked("Адрес содержит недопустимые или скрытые символы.")
 if(!Regex("https?://",RegexOption.IGNORE_CASE).containsMatchIn(raw.take(8)))return blocked("Разрешены только ссылки на сайты HTTP и HTTPS.")
 val url=raw.toHttpUrlOrNull()?:return blocked("Не удалось распознать адрес сайта.")
 if(url.username.isNotEmpty()||url.password.isNotEmpty())return blocked("В адресе скрыты данные входа. Такая ссылка может вводить в заблуждение.")
 val host=url.host.trimEnd('.').lowercase()
 val parts=host.split('.');val ip=parts.mapNotNull{it.toIntOrNull()}
 val numeric=parts.all{it.matches(Regex("[0-9]+"))}
 val local4=numeric&&(ip.size!=4||ip.any{it !in 0..255}||parts.any{it.length>1&&it.startsWith('0')}||ip[0] in listOf(0,10,127)||ip[0]>=224||(ip[0]==169&&ip[1]==254)||(ip[0]==172&&ip[1] in 16..31)||(ip[0]==192&&ip[1]==168)||(ip[0]==100&&ip[1] in 64..127))
 if(!host.contains('.')||host.contains(':')||local4||Regex("(^|\\.)(localhost|local|internal|lan|home|test|invalid)$").containsMatchIn(host)||parts.any{it.startsWith("0x")})return blocked("Ссылка ведёт на локальный или служебный адрес. Переход из SocialNet заблокирован.")
 val reasons=mutableListOf<String>()
 if(url.scheme=="http")reasons.add("Сайт использует HTTP: соединение не защищено HTTPS.")
 if(parts.any{it.startsWith("xn--")})reasons.add("В имени сайта есть международные символы. Проверьте домен: похожие буквы могут использоваться для подмены.")
 if(numeric)reasons.add("Вместо имени сайта указан IP-адрес.")
 if(url.port!=(if(url.isHttps)443 else 80))reasons.add("В ссылке указан нестандартный порт.")
 if(host in setOf("bit.ly","t.co","tinyurl.com","goo.gl","clck.ru","vk.cc","is.gd")||Regex("(/away\\.php|/redirect)\\b",RegexOption.IGNORE_CASE).containsMatchIn(url.encodedPath))reasons.add("Ссылка может перенаправить на другой сайт. Конечный адрес пока неизвестен.")
 return LinkSafetyResult(url.toString(),host,false,reasons)
}
