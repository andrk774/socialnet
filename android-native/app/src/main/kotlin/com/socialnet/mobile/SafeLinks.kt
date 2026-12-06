package com.socialnet.mobile

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.sp
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull

fun openCheckedLink(context:Context,raw:String) {
 val result=checkExternalLink(raw)
 val base=BuildConfig.SERVER_URL.toHttpUrlOrNull();val target=result.url.toHttpUrlOrNull()
 if(!result.blocked&&base!=null&&target!=null&&base.scheme==target.scheme&&base.host==target.host&&base.port==target.port){openSection(context,target.encodedPath.trimStart('/')+(target.encodedQuery?.let{"?$it"}?:""));return}
 val text=buildString {
  if(result.host.isNotEmpty())append(result.host+"\n\n"+result.url+"\n\n")
  result.reasons.forEach{append("• $it\n\n")}
  if(!result.blocked)append("Проверен формат адреса. Содержимое сайта и дальнейшие перенаправления не проверены. Не вводите пароль Mango ID на незнакомом сайте.")
 }
 val dialog=android.app.AlertDialog.Builder(context).setTitle(if(result.blocked)"Переход заблокирован"else "Проверка ссылки").setMessage(text).setNegativeButton("Остаться",null)
 if(!result.blocked)dialog.setPositiveButton("Перейти на сайт"){_,_->
  runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(result.url)).addCategory(Intent.CATEGORY_BROWSABLE))}.onFailure{android.widget.Toast.makeText(context,"Не удалось открыть браузер",android.widget.Toast.LENGTH_LONG).show()}
 }
 dialog.show()
}

@Composable fun SafeLinkText(text:String,modifier:Modifier=Modifier) {
 val context=LocalContext.current;val color=MaterialTheme.colorScheme.primary
 val content=buildAnnotatedString {
  var last=0
  Regex("https?://[^\\s<>\"']+",RegexOption.IGNORE_CASE).findAll(text).forEach { match->
   append(text.substring(last,match.range.first))
   val raw=match.value.trimEnd('.',',','!','?',')')
   withLink(LinkAnnotation.Url(raw,TextLinkStyles(style=SpanStyle(color=color)),linkInteractionListener={openCheckedLink(context,raw)})){append(raw)}
   append(match.value.substring(raw.length));last=match.range.last+1
  }
  append(text.substring(last))
 }
 Text(content,modifier,fontSize=16.sp,lineHeight=22.sp)
}
