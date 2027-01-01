package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.LocalDate
import org.json.JSONArray
import org.json.JSONObject

internal data class ProfileField(val key:String,val title:String,val options:List<String> = emptyList(),val multiline:Boolean=false)
internal val profileFields=mapOf(
    "profile" to listOf(
        ProfileField("summary", "Краткая информация", multiline=true),
        ProfileField("gender", "Пол", listOf("Мужской", "Женский")),
        ProfileField("birth_date", "Дата рождения в профиле"),
        ProfileField("family_status", "Семейное положение", listOf("Не женат / не замужем", "В отношениях", "Помолвлен(а)", "Женат / замужем", "Всё сложно", "В активном поиске", "Влюблён(а)")),
        ProfileField("hometown", "Родной город"),
        ProfileField("languages", "Владение языками"),
    ),
    "contacts" to listOf(
        ProfileField("country", "Страна"),
        ProfileField("region", "Регион"),
        ProfileField("city", "Город"),
        ProfileField("address", "Адрес"),
        ProfileField("phone", "Мобильный телефон"),
        ProfileField("additional_phone", "Дополнительный телефон"),
        ProfileField("website", "Личный сайт"),
    ),
    "interests" to listOf(
        ProfileField("activities", "Деятельность", multiline=true),
        ProfileField("interests", "Интересы", multiline=true),
        ProfileField("music", "Любимая музыка", multiline=true),
        ProfileField("films", "Любимые фильмы", multiline=true),
        ProfileField("shows", "Любимые телешоу", multiline=true),
        ProfileField("books", "Любимые книги", multiline=true),
        ProfileField("games", "Любимые игры", multiline=true),
        ProfileField("quotes", "Любимые цитаты", multiline=true),
        ProfileField("about", "О себе", multiline=true),
    ),
    "education" to listOf(
        ProfileField("kind", "Уровень образования", listOf("Среднее и дополнительное", "Высшее")),
        ProfileField("name", "Учебное заведение"),
        ProfileField("city", "Город"),
        ProfileField("start_year", "Год начала обучения"),
        ProfileField("end_year", "Год окончания обучения"),
        ProfileField("graduation_year", "Год выпуска"),
        ProfileField("specialization", "Специализация"),
        ProfileField("class", "Класс / группа"),
    ),
    "career" to listOf(
        ProfileField("name", "Место работы"),
        ProfileField("city", "Город"),
        ProfileField("position", "Должность"),
        ProfileField("start_year", "Год начала работы"),
        ProfileField("end_year", "Год окончания работы"),
    ),
    "military" to listOf(
        ProfileField("country", "Страна"),
        ProfileField("name", "Воинская часть"),
        ProfileField("start_year", "Год начала службы"),
        ProfileField("end_year", "Год окончания службы"),
    ),
    "relatives" to listOf(
        ProfileField("relation", "Родство", listOf("Дедушка / бабушка", "Родитель", "Брат / сестра", "Ребёнок", "Внук / внучка", "Другое")),
        ProfileField("name", "Имя родственника"),
    ),
    "beliefs" to listOf(
        ProfileField("politics", "Политические предпочтения", listOf("Не интересуюсь", "Консервативные", "Умеренные", "Либеральные", "Социалистические", "Другие")),
        ProfileField("worldview", "Мировоззрение"),
        ProfileField("life_priority", "Главное в жизни", listOf("Семья и дети", "Карьера и деньги", "Развлечения и отдых", "Наука и исследования", "Совершенствование мира", "Саморазвитие", "Красота и искусство", "Слава и влияние")),
        ProfileField("people_priority", "Главное в людях", listOf("Ум и креативность", "Доброта и честность", "Красота и здоровье", "Власть и богатство", "Смелость и упорство", "Юмор и жизнелюбие")),
        ProfileField("smoking", "Отношение к курению", listOf("Резко отрицательное", "Отрицательное", "Нейтральное", "Компромиссное", "Положительное")),
        ProfileField("alcohol", "Отношение к алкоголю", listOf("Резко отрицательное", "Отрицательное", "Нейтральное", "Компромиссное", "Положительное")),
        ProfileField("inspiration", "Вдохновляют"),
    ),
)
private val sectionNames=mapOf(
    "profile" to "Профиль",
    "contacts" to "Контакты",
    "interests" to "Интересы",
    "education" to "Образование",
    "career" to "Карьера",
    "military" to "Военная служба",
    "relatives" to "Родственники",
    "beliefs" to "Жизненная позиция",
)

private val multiple = setOf("education","military","relatives","career")
private val visibility = mapOf("only_me" to "Только я","friends" to "Друзья","everyone" to "Все")

internal data class ProfileDraft(
    val section:String, val revision:Long, val access:String, val rows:List<Map<String,String>>
) {
    fun valid(today:LocalDate=LocalDate.now()):Boolean {
        if(section !in profileFields || access !in visibility || rows.size>30 || revision<0) return false
        if(section !in multiple && rows.size!=1) return false
        return rows.all { row ->
            val start=row["start_year"]?.toIntOrNull()
            val end=row["end_year"]?.toIntOrNull()
            (section !in multiple || !row["name"].isNullOrBlank()) &&
            (start==null || end==null || start<=end) && row.all { (key,raw) ->
                val value=raw.trim()
                when {
                    value.isEmpty() -> true
                    key.endsWith("_year") -> value.toIntOrNull()?.let { it in 1900..today.year+10 }==true
                    key=="birth_date" -> runCatching { LocalDate.parse(value) in today.minusYears(120)..today }.getOrDefault(false)
                    key=="website" -> runCatching { val u=java.net.URI(value)
                        u.scheme in setOf("https","http") && u.host!=null && u.userInfo==null }.getOrDefault(false)
                    else -> value.codePointCount(0,value.length)<=2000
                }
            }
        }
    }
    fun toRequest()=JSONObject().put("section",section).put("revision",revision).put("visibility",access)
        .put("fields", if(section in multiple) JSONObject() else JSONObject(rows.single()))
        .put("items", JSONArray().also { arr -> if(section in multiple) rows.forEach { arr.put(JSONObject(it)) } })
}

private fun draftOf(section:String, item:JSONObject?):ProfileDraft {
    fun asMap(o:JSONObject)=o.keys().asSequence().associateWith { o.optString(it) }
    return ProfileDraft(section,item?.optLong("revision")?:0L,item?.optString("visibility")?: "only_me",
        if (section in multiple) item?.objectItems()?.map(::asMap).orEmpty()
        else listOf(asMap(item?.optJSONObject("fields")?:JSONObject())))
}

@Composable
internal fun ProfileSections(api:SocialnetApi, path:String, onBack:()->Unit) {
    var tab by remember { mutableStateOf(path.substringAfter("?section=","profile")) }
    var draft by remember { mutableStateOf<ProfileDraft?>(null) }
    var pending by remember { mutableStateOf<String?>(null) }
    var generation by remember { mutableIntStateOf(0) }
    fun leave(next:String) {
        if(draft!=null) { pending=next;return }
        if(next.isEmpty()) onBack() else { tab=next;generation++ }
    }
    pending?.let { destination -> CollectionConfirm("Выйти без сохранения?","Изменения этой части анкеты будут потеряны.","Выйти",{pending=null}) {
        val next=destination
        draft=null
        leave(next)
    }
    }
    key(tab,generation) {
        SectionForm("Анкета",{leave("")},{
            val owner=api.request("/users/me",allowOffline=false).getLong("id")
            (api.request("/users/me/profile-sections",allowOffline=false).objectItems().find { it.optString("section")==tab }
                ?: JSONObject().put("section",tab).put("visibility","only_me")).put("viewer",owner)
        }) { page,data ->
            val original=remember(data) { draftOf(tab,data) }
            val form=draft ?: original
            val active=!page.busy
            fun change(value:ProfileDraft) { draft=value.takeUnless { it==original };page.notice="" }
            FormChoice("Раздел",sectionNames,tab,active) { if(it!=tab) leave(it) }
            FormChoice("Кто видит",visibility,form.access,active) { change(form.copy(access=it)) }
            if(form.revision!=original.revision) Text("Есть более свежая версия. Сбросьте изменения, чтобы загрузить её.")
            form.rows.forEachIndexed { index,row ->
                if(tab in multiple) {
                    HorizontalDivider()
                    Row {
                        Text("Запись ${index+1}",Modifier.weight(1f))
                        if(index>0) TextButton(enabled=active,onClick={
                            change(form.copy(rows=form.rows.toMutableList().apply { add(index-1,removeAt(index)) }))
                        }){ Text("Выше") }
                        TextButton(enabled=active,onClick={
                            change(form.copy(rows=form.rows.filterIndexed { i,_ -> i!=index }))
                        }){ Text("Убрать") }
                    }
                }
                profileFields.getValue(tab).forEach { field ->
                    val value=row[field.key].orEmpty()
                    val label=field.title+when {
                        field.key=="birth_date" -> " (ГГГГ-ММ-ДД)"
                        field.key=="name" -> " *"
                        field.key=="website" -> " (https://…)"
                        else -> ""
                    }
                    fun set(v:String) { change(form.copy(rows=form.rows.mapIndexed { i,old ->
                        if(index==i) old+(field.key to v) else old
                    })) }
                    if(field.options.isEmpty()) FormInput(label,value,active,2000,field.multiline,::set)
                    else FormChoice(label,mapOf("" to "Не выбрано")+field.options.associateWith { it },value,active,::set)
                }
            }
            if(tab in multiple && form.rows.size<30) OutlinedButton(enabled=active,onClick={
                change(form.copy(rows=form.rows+listOf(emptyMap())))
            }) { Text("Добавить запись") }
            if(!form.valid()) Text("Заполните обязательные поля, проверьте даты и адрес сайта.")
            Row {
                Button(enabled=active && draft!=null && form.valid() && form.revision==original.revision,onClick={
                    page.run {
                        val owner=data.getLong("viewer")
                        page.response=api.ownerWrite(owner,"/users/me/profile-sections/$tab",form.toRequest(),"PUT").put("viewer",owner)
                        draft=null
                        page.notice="Изменения сохранены"
                    }
                }) { Text("Сохранить") }
                TextButton(enabled=active && draft!=null,onClick={draft=null;page.error=""}){Text("Сбросить")}
            }
        }
    }
}


@Composable
internal fun VisibleProfileFields(api:SocialnetApi,id:Long) {
    var response by remember(api,id) { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(api,id) {
        try { response=api.request("/users/$id/profile-sections",allowOffline=false) }
        catch(e:kotlinx.coroutines.CancellationException){throw e}
        catch(_:Exception){response=null}
    }
    response?.objectItems()?.forEach { section ->
        val name=section.optString("section")
        val rows=if(name in multiple) section.objectItems() else listOfNotNull(section.optJSONObject("fields"))
        val lines=rows.map { row -> profileFields[name].orEmpty().mapNotNull { field ->
            if(row.isNull(field.key)) null else row.optString(field.key).takeIf { it.isNotBlank() }?.let { field.title+" · "+it }
        }.joinToString("\n") }.filter { it.isNotBlank() }
        if(lines.isNotEmpty()) {
            Text(sectionNames[name].orEmpty(),style=MaterialTheme.typography.titleMedium)
            lines.forEach { Text(it) }
        }
    }
}
