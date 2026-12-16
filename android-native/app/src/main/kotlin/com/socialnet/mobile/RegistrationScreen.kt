package com.socialnet.mobile

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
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
internal fun RegistrationScreen(vm: MobileModel, onBack: () -> Unit) {
    val context = LocalContext.current
    val focus = LocalFocusManager.current
    val colors = MaterialTheme.colorScheme
    var email by rememberSaveable { mutableStateOf("") }
    var first by rememberSaveable { mutableStateOf("") }
    var last by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var visible by remember { mutableStateOf(false) }
    var adult by rememberSaveable { mutableStateOf(false) }
    var terms by rememberSaveable { mutableStateOf(false) }
    var consent by rememberSaveable { mutableStateOf(false) }
    val usernameError = signupNameError(username)
    val valid = android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches() &&
        first.isNotBlank() && usernameError == null &&
        validSignupPassword(password) && adult && terms && consent
    BackHandler { if (!vm.busy) onBack() }

    Surface(color = colors.background) {
        BoxWithConstraints(Modifier.fillMaxSize().systemBarsPadding().imePadding()) {
            val namesInRow = maxWidth >= 360.dp && LocalDensity.current.fontScale <= 1.15f
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState())
                    .padding(horizontal = 20.dp, vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Column(
                    Modifier.widthIn(max = 520.dp).fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(16.dp),
                ) {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                        FilledTonalIconButton(
                            onClick = onBack, enabled = !vm.busy,
                            colors = IconButtonDefaults.filledTonalIconButtonColors(
                                containerColor = colors.surface, contentColor = colors.onSurface,
                            ),
                        ) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Вернуться ко входу") }
                        Spacer(Modifier.width(12.dp))
                        Text("socialnet", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.weight(1f))
                        TextButton(onClick = onBack, enabled = !vm.busy) { Text("Войти") }
                    }

                    Column(Modifier.padding(top = 8.dp, bottom = 8.dp)) {
                        Text(
                            "Создайте аккаунт", style = MaterialTheme.typography.headlineLarge,
                            fontWeight = FontWeight.Bold, letterSpacing = (-0.6).sp,
                        )
                        Spacer(Modifier.height(8.dp))
                        Text(
                            "Друзья, общение и любимая музыка —\nвсё начинается с вашего профиля.",
                            style = MaterialTheme.typography.bodyLarge, color = colors.onSurfaceVariant,
                        )
                    }

                    RegistrationCard("О вас", Icons.Outlined.PersonOutline) {
                        if (namesInRow) {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                RegistrationField(first, { first = it.take(64) }, "Имя", !vm.busy,
                                    modifier = Modifier.weight(1f), hint = "Обязательно",
                                    keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                                RegistrationField(last, { last = it.take(64) }, "Фамилия", !vm.busy,
                                    modifier = Modifier.weight(1f), hint = "Необязательно",
                                    keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                            }
                        } else {
                            RegistrationField(first, { first = it.take(64) }, "Имя", !vm.busy,
                                keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                            RegistrationField(last, { last = it.take(64) }, "Фамилия", !vm.busy,
                                hint = "Необязательно",
                                keyboard = KeyboardOptions(capitalization = KeyboardCapitalization.Words))
                        }
                        RegistrationField(
                            username, { username = cleanSignupName(it) }, "Имя пользователя", !vm.busy,
                            icon = Icons.Outlined.AlternateEmail,
                            hint = if (username.isBlank()) "Например, marina_24" else usernameError ?: "3–32 символа, латиница, цифры и _",
                            keyboard = KeyboardOptions(autoCorrectEnabled = false),
                        )
                    }

                    RegistrationCard("Данные для входа", Icons.Outlined.LockOpen) {
                        RegistrationField(
                            email, { email = it.take(254) }, "Электронная почта", !vm.busy,
                            icon = Icons.Outlined.MailOutline,
                            keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, autoCorrectEnabled = false),
                        )
                        RegistrationField(
                            password, { password = it }, "Пароль", !vm.busy,
                            icon = Icons.Outlined.Lock, hint = if (password.isNotEmpty() && !validSignupPassword(password)) "Нужно от 8 до 128 символов" else "От 8 до 128 символов",
                            keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
                            transformation = if (visible) VisualTransformation.None else PasswordVisualTransformation(),
                            trailing = {
                                IconButton(onClick = { visible = !visible }, enabled = !vm.busy) {
                                    Icon(if (visible) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        if (visible) "Скрыть пароль" else "Показать пароль")
                                }
                            },
                        )
                    }

                    val linkStyles = TextLinkStyles(style = SpanStyle(
                        color = colors.primary, textDecoration = TextDecoration.Underline,
                    ))
                    fun AnnotatedString.Builder.document(key: String, label: String) {
                        val url = BuildConfig.SERVER_URL + "legal/$key"
                        withLink(LinkAnnotation.Url(url, linkStyles,
                            linkInteractionListener = { openCheckedLink(context, url) })) { append(label) }
                    }
                    Surface(shape = RoundedCornerShape(24.dp), color = colors.surface.copy(alpha = 0.65f)) {
                        Column(Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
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
                    Button(
                        enabled = valid && !vm.busy, shape = RoundedCornerShape(18.dp),
                        onClick = {
                            focus.clearFocus()
                            vm.register(JSONObject().put("email", email.trim()).put("password", password)
                                .put("username", username).put("first_name", first.trim()).put("last_name", last.trim())
                                .put("age_confirmed", adult).put("accept_terms", terms).put("pd_consent", consent))
                        },
                        modifier = Modifier.fillMaxWidth().heightIn(min = 58.dp),
                        contentPadding = PaddingValues(horizontal = 24.dp, vertical = 16.dp),
                    ) {
                        if (vm.busy) {
                            CircularProgressIndicator(Modifier.size(20.dp), color = colors.onPrimary, strokeWidth = 2.dp)
                            Spacer(Modifier.width(12.dp))
                        }
                        Text(if (vm.busy) "Создаём аккаунт…" else "Создать аккаунт", style = MaterialTheme.typography.titleMedium)
                        if (!vm.busy) {
                            Spacer(Modifier.width(12.dp))
                            Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(20.dp))
                        }
                    }
                    TextButton(onClick = onBack, enabled = !vm.busy, modifier = Modifier.fillMaxWidth()) {
                        Text("Уже есть аккаунт? Войти")
                    }
                    Spacer(Modifier.height(8.dp))
                }
            }
        }
    }
}

@Composable
private fun RegistrationCard(title: String, icon: ImageVector, content: @Composable ColumnScope.() -> Unit) {
    val colors = MaterialTheme.colorScheme
    Surface(
        modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(28.dp), color = colors.surface,
        border = BorderStroke(1.dp, colors.outlineVariant.copy(alpha = 0.35f)),
    ) {
        Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.padding(bottom = 4.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Surface(shape = RoundedCornerShape(10.dp), color = colors.primary.copy(alpha = 0.09f)) {
                    Icon(icon, null, Modifier.padding(8.dp).size(20.dp), tint = colors.primary)
                }
                Text(title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            }
            content()
        }
    }
}

@Composable
private fun RegistrationField(
    value: String, onChange: (String) -> Unit, label: String, enabled: Boolean,
    modifier: Modifier = Modifier, icon: ImageVector? = null, hint: String? = null,
    keyboard: KeyboardOptions = KeyboardOptions(),
    transformation: VisualTransformation = VisualTransformation.None,
    trailing: (@Composable () -> Unit)? = null,
) {
    val focus = LocalFocusManager.current
    val colors = MaterialTheme.colorScheme
    SocialTextField(
        value, onChange, label = { Text(label) }, singleLine = true, enabled = enabled,
        modifier = modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp),
        colors = OutlinedTextFieldDefaults.colors(
            unfocusedContainerColor = colors.background.copy(alpha = 0.35f),
            focusedContainerColor = colors.background.copy(alpha = 0.35f),
            unfocusedBorderColor = colors.outlineVariant.copy(alpha = 0.7f),
            unfocusedLeadingIconColor = colors.onSurfaceVariant,
        ),
        leadingIcon = icon?.let { { Icon(it, null, Modifier.size(21.dp)) } },
        supportingText = hint?.let { { Text(it, style = MaterialTheme.typography.bodySmall) } },
        trailingIcon = trailing, visualTransformation = transformation,
        keyboardOptions = keyboard.copy(imeAction = if (keyboard.imeAction == ImeAction.Default) ImeAction.Next else keyboard.imeAction),
        keyboardActions = KeyboardActions(onNext = { focus.moveFocus(FocusDirection.Next) }, onDone = { focus.clearFocus() }),
    )
}

@Composable
private fun RegistrationAgreement(checked: Boolean, onChange: (Boolean) -> Unit, enabled: Boolean, label: AnnotatedString) {
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))
            .toggleable(checked, enabled = enabled, role = Role.Checkbox, onValueChange = onChange)
            .padding(horizontal = 4.dp, vertical = 4.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Checkbox(checked, onCheckedChange = null, enabled = enabled, modifier = Modifier.size(48.dp))
        Text(label, Modifier.weight(1f).padding(top = 13.dp, bottom = 13.dp, end = 8.dp),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
