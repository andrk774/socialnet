package com.socialnet.mobile

import android.net.Uri
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import androidx.compose.ui.Alignment

@Composable
internal fun BusinessSection(api: SocialnetApi, section: String, onBack: () -> Unit) = key(api, section) {
    val page = section.substringBefore('?')
    val route = remember { Uri.parse("/$section") }
    val title = when (page) {
        "forms" -> "Заявки"
        "booking" -> "Запись и расписание"
        "workflows" -> "Согласования"
        else -> error("Неизвестный раздел")
    }
    DeskShell(api, title, section, onBack) { desk, recheck ->
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(desk.result.ifBlank {
                when (page) {
                    "forms" -> "Messenger и CloudBox"
                    "booking" -> "Mango Booking"
                    else -> "Сценарии сообщества"
                }
            }, Modifier.weight(1f), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
            TextButton({
                desk.result = ""
                desk.error = ""
                desk.revision++
                recheck()
            }, enabled = !desk.busy) { Text("Обновить") }
        }
        if (desk.error.isNotBlank()) Text(desk.error, color = MaterialTheme.colorScheme.error)
        when (page) {
            "booking" -> BusinessBooking(desk)
            "forms" -> BusinessForms(desk, route)
            "workflows" -> BusinessWorkflows(desk, route.getQueryParameter("community")?.toLongOrNull()?.takeIf { it > 0 })
        }
    }
}
