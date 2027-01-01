package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONObject
import java.util.UUID

private val ticketKinds=mapOf("support" to "Вопрос в поддержку","bug" to "Ошибка","appeal" to "Апелляция")
private val ticketStates=mapOf("open" to "Открыто","triaged" to "Принято","in_progress" to "В работе",
    "waiting" to "Ожидает ответа","resolved" to "Решено","closed" to "Закрыто")
private val reportStates=mapOf("open" to "На рассмотрении","resolved" to "Приняты меры","dismissed" to "Отклонена",
    "pending" to "Обжалование отправлено","upheld" to "Решение подтверждено","reopened" to "Назначена повторная проверка")

@Composable
internal fun SupportDesk(api:SocialnetApi,section:String,onBack:()->Unit) {
    val reports=section=="reports/mine"
    var selected by remember { mutableStateOf(section.substringAfter("?ticket=","").toLongOrNull()) }
    var before by remember { mutableLongStateOf(0L) }
    var after by remember { mutableLongStateOf(0L) }
    var status by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("") }
    var query by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    val ticket=selected
    val path=when {
        reports -> "/reports/mine"+if(before>0)"?before=$before" else ""
        ticket!=null -> "/tickets/$ticket?after=$after"
        else -> "/tickets?before=$before&status=$status&kind=$kind&q="+Uri.encode(search)
    }
    fun back() { if(ticket==null) onBack() else { selected=null;after=0 } }
    suspend fun load():JSONObject {
        val owner=api.request("/users/me",allowOffline=false).getLong("id")
        return api.request(path,allowOffline=false).put("viewer",owner)
    }
    key(path) {
        SectionForm(if(reports)"Мои жалобы" else "Поддержка",::back,::load) { page,data ->
            val enabled=!page.busy
            val owner=data.getLong("viewer")
            val next=data.optLong(if(reports)"before" else "next_cursor")
            if(reports) {
                Text("Решение модератора можно обжаловать один раз.")
                data.objectItems().forEach { r -> key(r.getLong("id")) {
                    HorizontalDivider()
                    Text("№${r.getLong("id")} · "+reportStates[r.optString("status")],style=MaterialTheme.typography.titleMedium)
                    listOf("created_at","reason","explanation","appeal","appeal_reply").forEach {
                        if(!r.isNull(it) && r.optString(it).isNotBlank()) Text(r.optString(it))
                    }
                    val state=if(r.isNull("appeal_state")) "" else r.optString("appeal_state")
                    reportStates[state]?.let { Text(it) }
                    if(state.isBlank() && r.optString("status") in setOf("resolved","dismissed")) {
                        var reason by remember { mutableStateOf("") }
                        var confirm by remember { mutableStateOf(false) }
                        FormInput("Почему вы не согласны?",reason,enabled,1000,true){reason=it}
                        OutlinedButton(enabled=enabled && reason.isNotBlank(),onClick={confirm=true}){Text("Обжаловать")}
                        if(confirm) CollectionConfirm("Отправить обжалование?",reason,"Отправить",{confirm=false}) {
                            page.run {
                                api.ownerWrite(owner,"/reports/${r.getLong("id")}/appeal",JSONObject().put("text",reason.trim()))
                                reason=""
                                page.response=load()
                            }
                        }
                    }
                } }
            } else if(ticket!=null) {
                val info=data.getJSONObject("ticket")
                val closed=info.optString("status") in setOf("closed","resolved")
                val mayReply=data.optJSONObject("permissions")?.optBoolean("reply")==true
                Text("#$ticket · "+info.getString("subject"),style=MaterialTheme.typography.titleLarge)
                Text(ticketStates[info.optString("status")].orEmpty())
                if(mayReply) OutlinedButton(enabled=enabled,onClick={page.run {
                    api.ownerWrite(owner,"/tickets/$ticket",JSONObject().put("status",if(closed)"open" else "closed")
                        .put("revision",info.getLong("revision")),"PATCH")
                    page.response=load()
                }}) { Text(if(closed)"Открыть заново" else "Закрыть обращение") }
                data.objectItems().forEach { row ->
                    HorizontalDivider()
                    Text(if(row.optBoolean("staff"))"Поддержка" else "Вы",style=MaterialTheme.typography.titleMedium)
                    Text(row.getString("body"))
                    Text(row.optString("created_at"),style=MaterialTheme.typography.labelSmall)
                }
                if(after>0) TextButton(onClick={after=0},enabled=enabled) {Text("В начало переписки")}
                if(next>after) TextButton(onClick={after=next},enabled=enabled) {Text("Следующие сообщения")}
                if(mayReply && !closed) {
                    var message by remember { mutableStateOf("") }
                    FormInput("Ваш ответ",message,enabled,5000,true){message=it}
                    Button(enabled=enabled && message.isNotBlank(),onClick={page.run {
                        api.ownerWrite(owner,"/tickets/$ticket",JSONObject().put("message",message.trim()).put("internal",false))
                        message=""
                        page.notice="Ответ отправлен"
                        page.response=load()
                    }}){Text("Ответить")}
                }
            } else {
                var compose by remember { mutableStateOf(false) }
                var subject by remember { mutableStateOf("") }
                var message by remember { mutableStateOf("") }
                var type by remember { mutableStateOf("support") }
                val requestId=remember(type,subject,message) {UUID.randomUUID().toString()}
                FilledTonalButton(onClick={compose=!compose},enabled=enabled){Text(if(compose)"Свернуть" else "Новое обращение")}
                if(compose) {
                    FormChoice("Тип",ticketKinds,type,enabled){type=it}
                    FormInput("Тема",subject,enabled,200){subject=it}
                    FormInput("Сообщение",message,enabled,5000,true){message=it}
                    Button(enabled=enabled && subject.isNotBlank() && message.isNotBlank(),onClick={page.run {
                        val response=api.ownerWrite(owner,"/tickets",JSONObject().put("subject",subject.trim()).put("message",message.trim())
                            .put("kind",type).put("request_id",requestId))
                        selected=response.getLong("id")
                        before=0L
                    }}){Text("Отправить")}
                } else {
                    FormInput("Поиск по обращениям",query,enabled,200){query=it}
                    TextButton(onClick={before=0;search=query.trim()},enabled=enabled){Text("Найти")}
                    FormChoice("Статус",mapOf("" to "Все")+ticketStates,status,enabled){before=0;status=it}
                    FormChoice("Категория",mapOf("" to "Все")+ticketKinds,kind,enabled){before=0;kind=it}
                    data.objectItems().forEach { item ->
                        OutlinedButton(modifier=Modifier.fillMaxWidth(),enabled=enabled,onClick={selected=item.getLong("id")}) {
                            Text("#${item.getLong("id")} · ${item.getString("subject")} · "+ticketStates[item.optString("status")])
                        }
                    }
                }
            }
            if(ticket==null) {
                if(data.objectItems().isEmpty()) Text(if(reports)"Вы пока не отправляли жалоб" else "Обращений не найдено")
                if(next>0) TextButton(onClick={before=next},enabled=enabled){Text("Более ранние")}
                if(before>0) TextButton(onClick={before=0},enabled=enabled){Text("К последним")}
            }
        }
    }
}
