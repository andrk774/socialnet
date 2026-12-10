package com.socialnet.mobile

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.socialnet.mobile.theme.MangoTheme

/** Public rationale required by Health Connect. Opening it never reads or sends health data. */
class HealthPermissionsRationaleActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MangoTheme {
                Surface(Modifier.fillMaxSize()) {
                    Column(Modifier.systemBarsPadding().verticalScroll(rememberScrollState()).padding(24.dp), verticalArrangement = Arrangement.spacedBy(18.dp)) {
                        Text("Данные здоровья в SocialNet", style = MaterialTheme.typography.headlineSmall)
                        Text("ИИ-ассистент помогает объяснить сводку активности, которую вы решили ему передать. Через Health Connect можно прочитать шаги, расстояние, длительность тренировок и сессий сна, а также средний, минимальный и максимальный пульс из Samsung Health или Google Fit.")
                        Text("Каждый показатель включается отдельно. SocialNet читает данные только по нажатию «Показать сводку» за сегодня или последние 7 календарных дней. Приложение не записывает данные в Health Connect и не читает их в фоне.")
                        Text("Сначала сводка показывается на устройстве. Только после отдельного подтверждения она передаётся на настроенный сервер SocialNet и подключённому провайдеру ИИ. Это чувствительные сведения: проверьте получателя и содержимое перед отправкой.")
                        Text("Исходные записи, маршруты и учётные данные Samsung или Google не отправляются. Сводка и полученный ответ не включаются автоматически в дальнейшие запросы. В приложении они остаются только в памяти текущего экрана ассистента.")
                        Text("В разделе ассистента «Здоровье и активность» можно отключить доступ SocialNet. Разрешения также отзываются в Health Connect. Отзыв останавливает новое чтение, но не отзывает уже отправленный запрос у сервера или провайдера.")
                        Text("Ответ ИИ может содержать ошибки и не является медицинским диагнозом.")
                        Button(onClick = ::finish, modifier = Modifier.fillMaxWidth()) { Text("Понятно") }
                    }
                }
            }
        }
    }
}
