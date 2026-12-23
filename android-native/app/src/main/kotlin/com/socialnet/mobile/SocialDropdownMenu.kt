package com.socialnet.mobile

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.unit.dp

/** Shared menu appearance; Android owns focus, scrolling and outside/Back dismissal. */
@Composable internal fun SocialDropdownMenu(
    expanded:Boolean,
    onDismissRequest:()->Unit,
    content:@Composable ColumnScope.()->Unit,
) {
    val width=(LocalConfiguration.current.screenWidthDp-32).coerceIn(128,312).dp
    DropdownMenu(expanded=expanded,onDismissRequest=onDismissRequest,
        modifier=Modifier.width(width),shape=RoundedCornerShape(24.dp),
        containerColor=MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha=.96f),
        tonalElevation=0.dp,shadowElevation=8.dp,
        border=BorderStroke(1.dp,MaterialTheme.colorScheme.outlineVariant.copy(alpha=0.5f)),
        content=content)
}

@Composable internal fun SocialDropdownMenuItem(
    text:@Composable ()->Unit,
    onClick:()->Unit,
    leadingIcon:(@Composable ()->Unit)?=null,
    enabled:Boolean=true,
) {
    DropdownMenuItem(text={ProvideTextStyle(MaterialTheme.typography.bodyLarge,text)},
        onClick=onClick,enabled=enabled,
        modifier=Modifier.padding(horizontal=8.dp).clip(RoundedCornerShape(16.dp)).heightIn(min=56.dp),
        contentPadding=PaddingValues(horizontal=12.dp,vertical=8.dp),
        leadingIcon=leadingIcon?.let { icon -> {
            Box(Modifier.size(36.dp).background(MaterialTheme.colorScheme.surfaceContainerHighest,RoundedCornerShape(12.dp)),contentAlignment=Alignment.Center){icon()}
        } })
}
