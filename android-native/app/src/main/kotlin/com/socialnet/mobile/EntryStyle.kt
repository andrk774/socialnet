package com.socialnet.mobile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val blue = Color(0xFF0D50DA)
private val ink = Color(0xFF092972)

@Composable
private fun SocialMark(large: Boolean = false) {
    Box(Modifier.size(if (large) 54.dp else 34.dp)
        .background(Color.White, RoundedCornerShape(28)), contentAlignment = Alignment.Center) {
        Text("S", color = blue, fontWeight = FontWeight.Bold, fontSize = if (large) 34.sp else 21.sp,
            maxLines = 1, style = MaterialTheme.typography.headlineSmall)
    }
}

@Composable
internal fun EntryPage(
    background: AuthBackground, title: String, welcome: Boolean,
    actions: @Composable RowScope.() -> Unit, content: @Composable ColumnScope.() -> Unit,
) {
    val branded = background == AuthBackground.SYSTEM
    val colors = MaterialTheme.colorScheme
    val largeText = LocalDensity.current.fontScale > 1.2f
    Box(Modifier.fillMaxSize().background(colors.background).drawBehind {
        if (branded) {
            drawRect(Brush.linearGradient(listOf(Color(0xFF171961), Color(0xFF284CCB),
                Color(0xFF006BDD), Color(0xFF091748)), end = Offset(size.width * .45f, size.height)))
            drawRect(Brush.radialGradient(listOf(Color(0x857B38E7), Color.Transparent),
                center = Offset(0f, size.height * .25f), radius = size.height * .46f))
            drawRect(Brush.radialGradient(listOf(Color(0xB502C8FF), Color.Transparent),
                center = Offset(size.width, size.height * .58f), radius = size.height * .56f))
        }
    }.systemBarsPadding().imePadding(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = 490.dp).fillMaxWidth().verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Row(Modifier.fillMaxWidth().padding(start = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                SocialMark()
                Spacer(Modifier.width(8.dp))
                Text("SocialNet", Modifier.weight(1f), fontSize = if (largeText) 16.sp else 20.sp,
                    fontWeight = FontWeight.Bold, color = colors.onSurface)
                actions()
            }
            if (welcome) {
                Row(Modifier.fillMaxWidth().padding(horizontal = 6.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    Text("Ближе к тем,\nкто вам дорог", Modifier.weight(1f), fontSize = 22.sp,
                        lineHeight = 25.sp, color = colors.onSurface, fontWeight = FontWeight.Bold)
                    if (!largeText) Image(painterResource(R.drawable.social_entry_art), null,
                        Modifier.fillMaxWidth(.4f).aspectRatio(560f / 316f))
                }
            } else Spacer(Modifier.height(10.dp))
            Surface(shape = RoundedCornerShape(26.dp), modifier = Modifier.fillMaxWidth(),
                color = if (branded) Color(0x7A061348) else colors.surface,
                contentColor = colors.onSurface, border = BorderStroke(1.dp, colors.outlineVariant)) {
                Column(Modifier.padding(horizontal = 19.dp, vertical = 22.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    if (welcome) SocialMark(true)
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(title, style = MaterialTheme.typography.headlineSmall,
                            textAlign = TextAlign.Center, fontWeight = FontWeight.Bold)
                        if (welcome) Text("Добро пожаловать!", Modifier.padding(top = 5.dp),
                            color = colors.onSurfaceVariant, fontSize = 15.sp)
                    }
                    content()
                }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}

@Composable
internal fun EntryField(
    value: String, onChange: (String) -> Unit, label: String, hint: String, enabled: Boolean,
    modifier: Modifier = Modifier, icon: ImageVector? = null, userIcon: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions(), password: Boolean = false,
) {
    var visible by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val colors = MaterialTheme.colorScheme
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Text(label, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
        SocialTextField(value, onChange, enabled = enabled, singleLine = true,
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
            shape = RoundedCornerShape(50), textStyle = MaterialTheme.typography.bodyLarge,
            placeholder = { Text(hint, maxLines = 1, fontSize = 15.sp) },
            leadingIcon = icon?.let { { Icon(it, null, Modifier.size(20.dp)) } },
            trailingIcon = when {
                password -> { { IconButton(onClick = { visible = !visible }, enabled = enabled) {
                    Icon(if (visible) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                        if (visible) "Скрыть пароль" else "Показать пароль", Modifier.size(21.dp))
                } } }
                userIcon -> { { Icon(Icons.Outlined.PersonOutline, null, Modifier.size(21.dp)) } }
                else -> null
            },
            colors = OutlinedTextFieldDefaults.colors(
                focusedTextColor = colors.onSurface, unfocusedTextColor = colors.onSurface,
                unfocusedPlaceholderColor = colors.onSurfaceVariant, focusedPlaceholderColor = colors.onSurfaceVariant,
                focusedContainerColor = colors.surface.copy(alpha = .42f),
                unfocusedContainerColor = colors.surface.copy(alpha = .24f),
                unfocusedBorderColor = colors.outline, focusedBorderColor = colors.primary,
            ),
            visualTransformation = if (password && !visible) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = keyboard.copy(imeAction = if (keyboard.imeAction == ImeAction.Default) ImeAction.Next else keyboard.imeAction),
            keyboardActions = KeyboardActions(onNext = { focus.moveFocus(FocusDirection.Next) }, onDone = { focus.clearFocus() }))
    }
}

@Composable
internal fun EntryButton(label: String, enabled: Boolean, primary: Boolean = false,
                         mango: Boolean = false, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Button(onClick, enabled = enabled, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        border = if (primary) null else BorderStroke(1.dp, colors.outline),
        colors = if (primary) ButtonDefaults.buttonColors(disabledContainerColor = colors.primary.copy(alpha = .65f),
            disabledContentColor = colors.onPrimary.copy(alpha = .74f))
        else ButtonDefaults.buttonColors(containerColor = colors.surface.copy(alpha = .2f), contentColor = colors.onSurface)) {
        if (mango) {
            Text("M", Modifier.background(Color(0xFFFFD320), RoundedCornerShape(5.dp)).padding(horizontal = 4.dp),
                color = ink, fontSize = 13.sp, fontWeight = FontWeight.Bold)
            Spacer(Modifier.width(8.dp))
        }
        Text(label, fontSize = if (primary) 17.sp else 15.sp, fontWeight = FontWeight.SemiBold,
            textAlign = TextAlign.Center)
    }
}

@Composable
internal fun MangoOption(signup: Boolean, enabled: Boolean, action: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        HorizontalDivider(Modifier.weight(1f))
        Text(if (signup) "Или зарегистрируйтесь через" else "Или войдите через",
            style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center)
        HorizontalDivider(Modifier.weight(1f))
    }
    EntryButton("Mango ID", enabled, mango = true, onClick = action)
}
