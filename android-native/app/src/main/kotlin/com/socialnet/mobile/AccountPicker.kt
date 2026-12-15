package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AccountCircle
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

internal data class SavedAccount(val id: Long, val label: String)

@Composable internal fun AccountPicker(vm: MobileModel, close: () -> Unit) {
    AlertDialog(onDismissRequest = close, title = { Text("Аккаунты на устройстве") },
        text = {
            Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState())) {
                if (vm.ready) Text("Сейчас вы вошли как " + vm.name, style = MaterialTheme.typography.titleMedium)
                vm.savedAccounts.forEach { account ->
                    TextButton(enabled = !vm.busy && !vm.syncing, onClick = {
                        close()
                        vm.changeAccount(account.id)
                    }) {
                        Icon(Icons.Outlined.AccountCircle, null)
                        Spacer(Modifier.width(8.dp))
                        Text(account.label)
                    }
                }
                if (vm.ready) {
                    Text("При переключении музыка и загрузки остановятся. Чаты, черновики и скачанные треки сохранятся отдельно для каждого аккаунта.",
                        style = MaterialTheme.typography.bodySmall)
                    Text("Все сохранённые аккаунты доступны на этом устройстве. В настройках можно включить блокировку приложения.",
                        Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodySmall)
                    TextButton(enabled = !vm.busy && !vm.syncing, onClick = {
                        close()
                        vm.changeAccount(null)
                    }) { Text("Добавить аккаунт") }
                }
                if (vm.syncing) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        }, confirmButton = { TextButton(onClick = close) { Text("Закрыть") } })
}
