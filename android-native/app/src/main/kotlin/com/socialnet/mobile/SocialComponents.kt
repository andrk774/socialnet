package com.socialnet.mobile

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

@Composable fun SocialTabs(labels:List<String>,selected:Int,onSelect:(Int)->Unit){
 Row(Modifier.horizontalScroll(rememberScrollState()).padding(vertical=4.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
 labels.forEachIndexed{i,label->Surface(shape=RoundedCornerShape(12.dp),color=if(i==selected)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface){
 Box(Modifier.selectable(selected=i==selected,role=Role.Tab,onClick={onSelect(i)}).heightIn(min=48.dp).padding(horizontal=16.dp,vertical=12.dp)){
 Text(label,style=MaterialTheme.typography.titleSmall,color=if(i==selected)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
 }
 }}
 }
}
@Composable fun SocialSearch(value:String,onChange:(String)->Unit,hint:String,modifier:Modifier=Modifier){
 TextField(value,onChange,modifier=modifier,placeholder={Text(hint)},leadingIcon={Icon(Icons.Outlined.Search,null)},singleLine=true,shape=RoundedCornerShape(12.dp),
 colors=TextFieldDefaults.colors(focusedContainerColor=MaterialTheme.colorScheme.surfaceVariant,unfocusedContainerColor=MaterialTheme.colorScheme.surfaceVariant,focusedIndicatorColor=androidx.compose.ui.graphics.Color.Transparent,unfocusedIndicatorColor=androidx.compose.ui.graphics.Color.Transparent))
}
