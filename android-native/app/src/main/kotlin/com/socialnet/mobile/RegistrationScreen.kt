package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.*
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import org.json.JSONObject

internal fun cleanSignupName(raw: String): String {
    val name = raw.trim { it.isWhitespace() || it in '\u200B'..'\u200F' || it == '\u2060' || it == '\uFEFF' }
    return if (name.matches(Regex("@[A-Za-z0-9_]+"))) name.drop(1) else name
}

internal fun signupNameError(value: String): String? = when {
    value.any { it in 'А'..'я' || it == 'ё' || it == 'Ё' } -> "Переключитесь на английскую раскладку"
    value.length !in 3..32 -> "Введите от 3 до 32 символов"
    !Regex("[A-Za-z0-9_]+").matches(value) -> "Используйте латинские буквы, цифры и знак _"
    Regex("bot[0-9]+", RegexOption.IGNORE_CASE).matches(value) -> "Это имя зарезервировано"
    else -> null
}

internal fun validSignupPassword(value: String) = value.codePointCount(0, value.length) in 8..128

/** Same registration contract and three explicit consents as the website. */
@Composable
internal fun RegistrationScreen(
    vm: MobileModel, background: AuthBackground, onMango: () -> Unit, onBack: () -> Unit,
) {
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val colors = MaterialTheme.colorScheme
    var email by rememberSaveable { mutableStateOf("") }
    var first by rememberSaveable { mutableStateOf("") }
    var last by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var adult by rememberSaveable { mutableStateOf(false) }
    var terms by rememberSaveable { mutableStateOf(false) }
    var consent by rememberSaveable { mutableStateOf(false) }
    val usernameError = signupNameError(username)
    val valid = android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() &&
        first.isNotBlank() && usernameError == null &&
        validSignupPassword(password) && adult && terms && consent
    BackHandler { if (!vm.busy) onBack() }


    EntryPage(background, "Регистрация", welcome = false, actions = {
        IconButton(onClick = onBack, enabled = !vm.busy) {
            Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Вернуться ко входу")
        }
    }) {
        val names = KeyboardOptions(capitalization = KeyboardCapitalization.Words)
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val horizontal = maxWidth >= 290.dp && LocalDensity.current.fontScale <= 1.15f
            @Composable fun First(mod: Modifier) {
                EntryField(first, { first = it.take(64) }, "Имя", "Анна", !vm.busy, mod,
                    icon = Icons.Outlined.PersonOutline, keyboard = names)
            }
            @Composable fun Last(mod: Modifier) {
                EntryField(last, { last = it.take(64) }, "Фамилия", "Иванова", !vm.busy, mod,
                    icon = Icons.Outlined.PersonOutline, keyboard = names)
            }
            if (horizontal) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    First(Modifier.weight(1f))
                    Last(Modifier.weight(1f))
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    First(Modifier)
                    Last(Modifier)
                }
            }
        }
        Column {
            EntryField(username, { username = cleanSignupName(it) }, "Имя пользователя", "alex_24",
                !vm.busy, icon = Icons.Outlined.AlternateEmail,
                keyboard = KeyboardOptions(autoCorrectEnabled = false))
            val warning = usernameError?.takeIf { username.isNotBlank() }
            Text(warning ?: "От 3 до 32 символов. Подойдут латинские буквы, цифры и знак _.",
                Modifier.padding(top = 5.dp), style = MaterialTheme.typography.bodySmall,
                color = if (warning == null) colors.onSurfaceVariant else colors.error)
        }
        EntryField(email, { email = it.take(254) }, "Почта", "name@example.com", !vm.busy,
            icon = Icons.Outlined.MailOutline,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false))
        EntryField(password, { password = it }, "Пароль", "От 8 символов", !vm.busy,
            icon = Icons.Outlined.Lock, password = true,
            keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done))
        if (password.isNotEmpty() && !validSignupPassword(password)) {
            Text("Нужно от 8 до 128 символов", color = colors.error, style = MaterialTheme.typography.bodySmall)
        }

        val linkStyles = TextLinkStyles(style = SpanStyle(
            color = colors.primary, textDecoration = TextDecoration.Underline,
        ))
        fun AnnotatedString.Builder.document(key: String, label: String) {
            val url = BuildConfig.SERVER_URL + "legal/$key"
            withLink(LinkAnnotation.Url(url, linkStyles,
                linkInteractionListener = { openCheckedLink(context, url) })) { append(label) }
        }
        Surface(shape = RoundedCornerShape(16.dp), color = colors.surface.copy(alpha = .26f),
            contentColor = colors.onSurface, border = BorderStroke(1.dp, colors.outlineVariant)) {
            Column(Modifier.padding(3.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                RegistrationAgreement(adult, { adult = it }, !vm.busy,
                    AnnotatedString("Мне исполнилось 18 лет"))
                RegistrationAgreement(terms, { terms = it }, !vm.busy, buildAnnotatedString {
                    append("Принимаю ")
                    document("terms", "пользовательское соглашение")
                    append(", ")
                    document("privacy", "политику обработки персональных данных")
                    append(", ")
                    document("community", "правила сообщества")
                    append(" и ")
                    document("moderation", "порядок модерации и обжалования")
                })
                RegistrationAgreement(consent, { consent = it }, !vm.busy, buildAnnotatedString {
                    append("Даю ")
                    document("consent", "согласие на обработку персональных данных")
                })
            }
        }

        if (vm.error.isNotBlank()) {
            Surface(shape = RoundedCornerShape(16.dp), color = colors.errorContainer) {
                Row(Modifier.padding(16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(Icons.Outlined.ErrorOutline, null, tint = colors.onErrorContainer)
                    Text(vm.error, style = MaterialTheme.typography.bodyMedium, color = colors.onErrorContainer)
                }
            }
        }

        EntryButton(if (vm.busy) "Создаём аккаунт…" else "Создать аккаунт", valid && !vm.busy, primary = true) {
            focus.clearFocus()
            vm.register(JSONObject().put("email", email.trim()).put("password", password)
                .put("username", username).put("first_name", first.trim()).put("last_name", last.trim())
                .put("age_confirmed", adult).put("accept_terms", terms).put("pd_consent", consent))
        }
        TextButton(onClick = onBack, enabled = !vm.busy) { Text("Уже есть аккаунт? Войти") }
        if (vm.mangoAvailable) MangoOption(true, !vm.busy, onMango)
    }
}

@Composable
private fun RegistrationAgreement(checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean, label: AnnotatedString) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .toggleable(checked, enabled = enabled, role = Role.Checkbox, onValueChange = onChange)
            .padding(end = 5.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Checkbox(checked, onCheckedChange = null, enabled = enabled, modifier = Modifier.size(48.dp))
        Text(label, Modifier.weight(1f).padding(top = 13.dp, bottom = 9.dp, end = 4.dp),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface)
    }
}
