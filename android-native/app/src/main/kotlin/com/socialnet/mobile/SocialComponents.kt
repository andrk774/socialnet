package com.socialnet.mobile

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

@Composable fun SocialTabs(labels:List<String>,selected:Int,onSelect:(Int)->Unit){
    val palette = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        labels.forEachIndexed { index, label ->
            val active = index == selected
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = if (active) palette.primaryContainer else palette.surfaceContainerLow,
                contentColor = if (active) palette.onPrimaryContainer else palette.onSurfaceVariant,
            ) {
                Box(Modifier.selectable(selected = active, role = Role.Tab, onClick = { onSelect(index) })
                    .sizeIn(minWidth = 48.dp, minHeight = 48.dp).padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center) {
                    Text(label, style = MaterialTheme.typography.titleSmall,
                        fontWeight = if (active) androidx.compose.ui.text.font.FontWeight.Bold else null)
                }
            }
        }
    }
}
@Composable fun SocialSearch(value:String,onChange:(String)->Unit,hint:String,modifier:Modifier=Modifier){
 TextField(value,onChange,modifier=modifier,placeholder={Text(hint)},leadingIcon={Icon(Icons.Outlined.Search,null)},
 trailingIcon=if(value.isEmpty()) null else {{ IconButton(onClick={onChange("")}){Icon(Icons.Outlined.Close,"Очистить поиск")} }},
 singleLine=true,shape=RoundedCornerShape(24.dp),
 colors=TextFieldDefaults.colors(focusedContainerColor=MaterialTheme.colorScheme.surfaceContainer,unfocusedContainerColor=MaterialTheme.colorScheme.surfaceContainer,focusedIndicatorColor=Color.Transparent,unfocusedIndicatorColor=Color.Transparent))
}
