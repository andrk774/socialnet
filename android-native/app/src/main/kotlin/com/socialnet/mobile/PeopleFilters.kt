package com.socialnet.mobile

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.net.URLEncoder

internal data class PeopleFilters(
    val city:String="", val gender:String="", val ageFrom:String="", val ageTo:String="",
    val work:String="", val education:String="", val school:String="", val schoolCity:String="", val graduationYear:String="",
    val family:String="", val username:String="", val withPhoto:Boolean=false, val alphabetical:Boolean=false,
) {
    val active get() = alphabetical || serverActive
    val serverActive get() = query().isNotEmpty()
    fun canSearch(text:String) = serverActive || text.trim().let { it.codePointCount(0,it.length) >= 2 }
    val error: String? get() = when {
        listOf(ageFrom,ageTo).any { it.isNotEmpty() && (it.toIntOrNull() ?: 0) !in 1..120 } -> "Возраст должен быть от 1 до 120 лет"
        ageFrom.isNotEmpty() && ageTo.isNotEmpty() && ageFrom.toInt() > ageTo.toInt() -> "Возраст «От» не должен быть больше «До»"
        graduationYear.isNotEmpty() && (graduationYear.toIntOrNull() ?: 0) !in 1900..(java.time.Year.now().value+10) -> "Проверьте год выпуска"
        else -> null
    }
    fun query():String = linkedMapOf("city" to city,"gender" to gender,"age_from" to ageFrom,"age_to" to ageTo,"work" to work,
        "education" to education,"school" to school,"school_city" to schoolCity,"graduation_year" to graduationYear,"family" to family,
        "username" to username.trim().removePrefix("@"),"with_photo" to if(withPhoto) "true" else "").filterValues { it.isNotBlank() }
        .entries.joinToString("") { "&${it.key}="+URLEncoder.encode(it.value.trim(),"UTF-8") }
}

@Composable private fun PeopleFilterChoice(label:String,value:String,onClick:()->Unit) {
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Text(label,style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
        Surface(onClick=onClick,shape=RoundedCornerShape(16.dp),color=MaterialTheme.colorScheme.surfaceContainer) {
            Row(Modifier.fillMaxWidth().padding(16.dp),verticalAlignment=Alignment.CenterVertically) {
                Text(value.ifBlank{"Не выбрано"},Modifier.weight(1f),color=if(value.isBlank())MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface)
                Icon(Icons.Outlined.ExpandMore,null)
            }
        }
    }
}

// Keep a fixed surface while the keyboard animates. Only its inner viewport
// changes height. Scrolling fields cannot start a competing sheet drag.
@Composable internal fun DirectoryFilterDialog(onClose:()->Unit,content:@Composable ()->Unit) {
    androidx.compose.ui.window.Dialog(
        onDismissRequest=onClose,
        properties=androidx.compose.ui.window.DialogProperties(
            usePlatformDefaultWidth=false, decorFitsSystemWindows=false
        )
    ) {
        Box(Modifier.fillMaxSize().systemBarsPadding().padding(top=12.dp),
            contentAlignment=Alignment.BottomCenter) {
            Surface(
                Modifier.widthIn(max=640.dp).fillMaxSize(),
                shape=RoundedCornerShape(topStart=24.dp,topEnd=24.dp),
                color=MaterialTheme.colorScheme.surface
            ) {
                Box(Modifier.fillMaxSize().imePadding()) { content() }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun PeopleFiltersSheet(initial:PeopleFilters,onClose:()->Unit,onApply:(PeopleFilters)->Unit) {
    var value by remember { mutableStateOf(initial) }
    var page by remember { mutableStateOf("") }
    val scroll=key(page) { rememberScrollState() }
    val families=listOf("Не женат / не замужем","В отношениях","Помолвлен(а)","Женат / замужем","Всё сложно","В активном поиске","Влюблён(а)")
    DirectoryFilterDialog(onClose) {
    if (BuildConfig.DEBUG) MeasurePanel(MeasuredPanel.FILTERS)
        Column(Modifier.fillMaxSize().padding(horizontal=16.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                if(page.isNotEmpty()) IconButton(onClick={page=""}){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад к фильтрам")}
                Text(when(page){"education"->"Образование";"family"->"Семейное положение";else->"Фильтры"},Modifier.weight(1f),style=MaterialTheme.typography.headlineSmall)
                IconButton(onClick=onClose){Icon(Icons.Outlined.Close,"Закрыть фильтры")}
            }
            Column(Modifier.weight(1f).verticalScroll(scroll),verticalArrangement=Arrangement.spacedBy(18.dp)) {
                when(page) {
                    "education" -> {
                        Text("Уровень образования",style=MaterialTheme.typography.labelLarge)
                        listOf("" to "Любое","Среднее и дополнительное" to "Среднее и дополнительное","Высшее" to "Высшее").forEach { (key,title) ->
                            Row(Modifier.fillMaxWidth().clickable{value=value.copy(education=key)}.padding(vertical=4.dp),verticalAlignment=Alignment.CenterVertically) {
                                RadioButton(value.education==key,onClick={value=value.copy(education=key)});Text(title)
                            }
                        }
                        SocialTextField(value.schoolCity,{value=value.copy(schoolCity=it.take(100))},label={Text("Город учебного заведения")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                        SocialTextField(value.school,{value=value.copy(school=it.take(100))},label={Text("Учебное заведение")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                        SocialTextField(value.graduationYear,{value=value.copy(graduationYear=it.filter(Char::isDigit).take(4))},label={Text("Год выпуска")},keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),modifier=Modifier.fillMaxWidth(),singleLine=true)
                    }
                    "family" -> (listOf("")+families).forEach { option ->
                        ListItem(modifier=Modifier.clickable{value=value.copy(family=option);page=""},headlineContent={Text(option.ifBlank{"Любое"})},trailingContent={if(value.family==option)Icon(Icons.Outlined.Check,"Выбрано")})
                    }
                    else -> {
                        SocialTextField(value.city,{value=value.copy(city=it.take(100))},label={Text("Город")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                        Text("Пол",style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                            listOf("" to "Любой","Мужской" to "Мужской","Женский" to "Женский").forEachIndexed { index,(key,title) ->
                                SegmentedButton(selected=value.gender==key,onClick={value=value.copy(gender=key)},shape=SegmentedButtonDefaults.itemShape(index,3),icon={}) { Text(title) }
                            }
                        }
                        Text("Возраст",style=MaterialTheme.typography.labelLarge,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        Row(horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                            SocialTextField(value.ageFrom,{value=value.copy(ageFrom=it.filter(Char::isDigit).take(3))},label={Text("От")},keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),modifier=Modifier.weight(1f),singleLine=true)
                            SocialTextField(value.ageTo,{value=value.copy(ageTo=it.filter(Char::isDigit).take(3))},label={Text("До")},keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number),modifier=Modifier.weight(1f),singleLine=true)
                        }
                        SocialTextField(value.work,{value=value.copy(work=it.take(100))},label={Text("Работа")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                        PeopleFilterChoice("Образование",listOf(value.education,value.schoolCity,value.school,value.graduationYear).filter{it.isNotBlank()}.joinToString(" · ")){page="education"}
                        PeopleFilterChoice("Семейное положение",value.family){page="family"}
                        SocialTextField(value.username,{value=value.copy(username=it.take(64))},label={Text("Имя пользователя")},modifier=Modifier.fillMaxWidth(),singleLine=true)
                        ListItem(headlineContent={Text("Только с фотографией")},trailingContent={Switch(value.withPhoto,{value=value.copy(withPhoto=it)})})
                        ListItem(headlineContent={Text("По алфавиту")},trailingContent={Switch(value.alphabetical,{value=value.copy(alphabetical=it)})})
                        Text("Учитываются только заполненные сведения профиля, которые доступны вам.",style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            value.error?.let { Text(it,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall) }
            Button(enabled=value.error==null,onClick={if(page.isNotEmpty())page="" else onApply(value)},modifier=Modifier.fillMaxWidth().heightIn(min=52.dp),shape=RoundedCornerShape(16.dp)) { Text(if(page.isEmpty())"Показать результаты" else "Готово") }
            TextButton(onClick={value=PeopleFilters()},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){Text("Очистить")}
            Spacer(Modifier.height(4.dp))
        }
    }
}
