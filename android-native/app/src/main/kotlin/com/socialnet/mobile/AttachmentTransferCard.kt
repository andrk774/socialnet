package com.socialnet.mobile

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.InsertDriveFile
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

@Composable internal fun AttachmentTransferCard(file:PendingAttachment,remove:(()->Unit)?=null,retry:(()->Unit)?=null) {
    Surface(shape=MaterialTheme.shapes.medium,color=MaterialTheme.colorScheme.surfaceContainerHigh) {
        Column(Modifier.width(240.dp).padding(10.dp).semantics { stateDescription=attachmentStateLabel(file.state) }) {
            Row(verticalAlignment=Alignment.CenterVertically) {
                Icon(Icons.Default.InsertDriveFile,null,Modifier.size(22.dp))
                Text(file.name,Modifier.weight(1f).padding(horizontal=8.dp),maxLines=2,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall)
                if(remove!=null) IconButton(onClick=remove) { Icon(Icons.Default.Close,"Убрать вложение: ${file.name}") }
                if(retry!=null && file.state=="failed") IconButton(onClick=retry) { Icon(Icons.Default.Refresh,"Повторить загрузку: ${file.name}") }
            }
            Text(attachmentStateLabel(file.state)+(if(file.state=="uploading")" · ${file.progress}%" else ""),style=MaterialTheme.typography.labelSmall)
            if(file.bytes > 0) Text(android.text.format.Formatter.formatShortFileSize(LocalContext.current,file.bytes),style=MaterialTheme.typography.labelSmall)
            if(file.state=="uploading") LinearProgressIndicator(progress={file.progress.coerceIn(0,100)/100f},modifier=Modifier.fillMaxWidth())
            if(file.error.isNotBlank()) Text(file.error,color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodySmall)
        }
    }
}
