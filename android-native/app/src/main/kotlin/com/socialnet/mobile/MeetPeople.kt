package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneOffset

internal fun adultBirth(raw:String, today:LocalDate=LocalDate.now(ZoneOffset.UTC)) =
    runCatching { LocalDate.parse(raw) in today.minusYears(100)..today.minusYears(18) }.getOrDefault(false)

@Composable
internal fun MeetPeople(api:SocialnetApi,onBack:()->Unit) {
    var mode by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("") }
    var interest by remember { mutableStateOf("") }
    var filters by remember { mutableStateOf("") }
    var chat by remember { mutableStateOf<ChatContact?>(null) }
    chat?.let { ProfileConversation(api,it){chat=null} }
    val url="/dating?mode=$mode$filters"
    suspend fun load():JSONObject {
        val owner=api.request("/users/me",allowOffline=false).getLong("id")
        val response=api.request("/dating/me",allowOffline=false).put("viewer",owner)
        if(response.optJSONObject("profile")?.optBoolean("visible")==true)
            response.put("items",api.request(url,allowOffline=false).getJSONArray("items"))
        return response
    }
    key(url) {
        SectionForm("Знакомства",onBack,::load) { page,data ->
            val user=data.getLong("viewer")
            val profile=data.optJSONObject("profile")
            var edit by remember(profile) { mutableStateOf(profile==null) }
            val enabled=!page.busy
            Text("Только для совершеннолетних. Участие добровольное.",style=MaterialTheme.typography.bodyMedium)
            if(profile!=null) OutlinedButton(onClick={edit=!edit},enabled=enabled){
                Text(if(edit)"К списку" else if(profile.optBoolean("visible"))"Моя анкета · видна" else "Моя анкета · скрыта")
            }
            if(edit) {
                var birth by remember { mutableStateOf(profile?.optString("birth_date")?.take(10).orEmpty()) }
                var place by remember { mutableStateOf(profile?.optString("city").orEmpty()) }
                var bio by remember { mutableStateOf(profile?.optString("bio").orEmpty()) }
                var tags by remember { mutableStateOf(profile?.optString("interests").orEmpty()) }
                var visible by remember { mutableStateOf(profile?.optBoolean("visible")==true) }
                FormInput("Дата рождения (ГГГГ-ММ-ДД)",birth,enabled && profile==null,10){birth=it}
                Text("После сохранения изменить дату здесь нельзя.")
                FormInput("Город",place,enabled,100){place=it}
                FormInput("О себе",bio,enabled,1000,true){bio=it}
                FormInput("Интересы через запятую",tags,enabled,300){tags=it}
                Row {
                    Checkbox(visible,{visible=it},enabled=enabled)
                    Text("Показывать анкету участникам знакомств")
                }
                if(birth.isNotEmpty() && !adultBirth(birth)) Text("Укажите корректную дату для возраста от 18 до 100 лет.")
                Button(enabled=enabled && adultBirth(birth) && bio.isNotBlank() && place.isNotBlank(),onClick={page.run {
                    api.ownerWrite(user,"/dating/me",JSONObject().put("birth_date",birth).put("city",place.trim())
                        .put("bio",bio.trim()).put("interests",tags.trim()).put("visible",visible),"PUT")
                    page.response=load()
                    page.notice="Анкета сохранена"
                }}){Text("Сохранить")}
            } else if(profile?.optBoolean("visible")==true) {
                TextButton(enabled=enabled,onClick={page.run {
                    api.ownerWrite(user,"/dating/boost",JSONObject())
                    page.notice="Анкета поднята на 30 минут"
                }}) {Text("Поднять анкету на 30 минут")}
                FormChoice("Список",mapOf("" to "Подбор","incoming" to "Я нравлюсь","likes" to "Мне нравятся",
                    "matches" to "Совпадения"),mode,enabled){mode=it}
                FormInput("Город",city,enabled,100){city=it}
                FormInput("Общий интерес",interest,enabled,100){interest=it}
                Button(enabled=enabled,onClick={filters="&city="+Uri.encode(city.trim())+"&interest="+Uri.encode(interest.trim())}){Text("Применить")}
                if(data.objectItems().isEmpty()) Text("Пока нет подходящих анкет")
                data.objectItems().forEach { row ->
                    val id=row.getLong("id")
                    HorizontalDivider()
                    Text(row.optString("first_name").ifBlank {row.optString("username")}+", "+row.optInt("age"),style=MaterialTheme.typography.titleLarge)
                    Text(row.optString("city"))
                    Text(row.optString("bio"))
                    Text(row.optString("interests"),color=MaterialTheme.colorScheme.primary)
                    if(row.optBoolean("matched")) {
                        Button(enabled=enabled,onClick={chat=row.toContact()}){Text("Начать разговор")}
                    } else {
                        Row(Modifier.fillMaxWidth()) {
                            mapOf("pass" to "Пропустить","like" to "Нравится","super" to "Суперлайк").forEach { (action,label) ->
                                TextButton(enabled=enabled,modifier=Modifier.weight(1f),onClick={page.run {
                                    api.ownerWrite(user,"/dating/$id/like",JSONObject().put("kind",action))
                                    page.response=load()
                                }}) {Text(label)}
                            }
                        }
                    }
                }
            } else Text("Анкета скрыта. Для подбора включите показ в настройках анкеты.")
        }
    }
}
