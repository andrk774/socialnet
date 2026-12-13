package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable internal fun MediaTabs(labels:List<String>,selected:Int,compact:Boolean=false,onSelect:(Int)->Unit){
 val side=if(compact)8.dp else 16.dp
 Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal=side,vertical=8.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
  labels.forEachIndexed { index,label ->
   Surface(shape=RoundedCornerShape(14.dp),color=if(index==selected)MaterialTheme.colorScheme.surfaceContainerHigh else MaterialTheme.colorScheme.surface,shadowElevation=if(index==selected)1.dp else 0.dp){
    Box(Modifier.selectable(selected=index==selected,role=Role.Tab,onClick={onSelect(index)}).heightIn(min=48.dp).padding(horizontal=side,vertical=12.dp)){
     Text(label,style=MaterialTheme.typography.titleMedium,fontWeight=FontWeight.SemiBold,color=if(index==selected)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
    }
   }
  }
 }
}

@Composable internal fun MediaEmpty(icon:ImageVector,title:String,description:String,action:String?=null,onAction:()->Unit={}){
 Column(Modifier.fillMaxWidth().padding(horizontal=24.dp,vertical=40.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(12.dp)){
  Surface(shape=RoundedCornerShape(24.dp),color=MaterialTheme.colorScheme.surfaceContainer){Box(Modifier.size(80.dp),contentAlignment=Alignment.Center){Icon(icon,null,Modifier.size(36.dp),tint=MaterialTheme.colorScheme.primary)}}
  Text(title,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.SemiBold)
  Text(description,style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant,textAlign=androidx.compose.ui.text.style.TextAlign.Center)
  if(action!=null)FilledTonalButton(onClick=onAction){Text(action)}
 }
}
