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
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

@Composable fun SocialTabs(labels:List<String>,selected:Int,onSelect:(Int)->Unit){
 Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).selectableGroup()){
 labels.forEachIndexed{i,label->
 Column(Modifier.width(IntrinsicSize.Max).selectable(selected=i==selected,role=Role.Tab,onClick={onSelect(i)}),horizontalAlignment=Alignment.CenterHorizontally){
 Box(Modifier.heightIn(min=48.dp).padding(horizontal=20.dp,vertical=12.dp),contentAlignment=Alignment.Center){
 Text(label,style=MaterialTheme.typography.titleSmall,color=if(i==selected)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
 }
 Box(Modifier.fillMaxWidth().height(3.dp).background(if(i==selected)MaterialTheme.colorScheme.primary else Color.Transparent))
 }}
 }
}
@Composable fun SocialSearch(value:String,onChange:(String)->Unit,hint:String,modifier:Modifier=Modifier){
 TextField(value,onChange,modifier=modifier,placeholder={Text(hint)},leadingIcon={Icon(Icons.Outlined.Search,null)},singleLine=true,shape=RoundedCornerShape(24.dp),
 colors=TextFieldDefaults.colors(focusedContainerColor=MaterialTheme.colorScheme.surfaceContainer,unfocusedContainerColor=MaterialTheme.colorScheme.surfaceContainer,focusedIndicatorColor=Color.Transparent,unfocusedIndicatorColor=Color.Transparent))
}
