package com.socialnet.mobile

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

@Composable internal fun MyTracksHeader(downloaded:Boolean,selecting:Boolean,enabled:Boolean,canEdit:Boolean,
    back:()->Unit,edit:()->Unit,menu:()->Unit,switch:(Boolean)->Unit){
    val primary=MaterialTheme.colorScheme.primary
    Row(Modifier.fillMaxWidth().padding(horizontal=6.dp),verticalAlignment=Alignment.CenterVertically) {
        IconButton(onClick=back,enabled=enabled){Icon(Icons.AutoMirrored.Outlined.ArrowBack,stringResource(R.string.library_back),tint=primary)}
        Text(stringResource(R.string.library_tracks),Modifier.weight(1f),style=MaterialTheme.typography.titleLarge,
            fontWeight=FontWeight.SemiBold,maxLines=1,overflow=TextOverflow.Ellipsis)
        IconButton(onClick=edit,enabled=canEdit){
            Icon(if(selecting)Icons.Outlined.Done else Icons.Outlined.Edit,
                if(selecting)"Завершить редактирование" else "Редактировать список",tint=if(canEdit)primary else Color.Gray)
        }
        IconButton(onClick=menu,enabled=enabled){Icon(Icons.Outlined.MoreHoriz,"Меню медиатеки",tint=primary)}
    }
    Row(Modifier.fillMaxWidth().padding(horizontal=8.dp,vertical=4.dp)) {
        listOf("Все","Скачанные").forEachIndexed { i,title ->
            val active=downloaded==(i==1)
            TextButton(onClick={switch(i==1)},enabled=enabled,modifier=Modifier.weight(1f),
                shape=RoundedCornerShape(10.dp),colors=ButtonDefaults.textButtonColors(
                    containerColor=if(active)MaterialTheme.colorScheme.surfaceContainerLow else Color.Transparent,
                    contentColor=if(active)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)){
                Text(title,fontWeight=if(active)FontWeight.Bold else FontWeight.Medium)
            }
        }
    }
}

@Composable private fun LibraryAction(label:String,icon:ImageVector,enabled:Boolean=true,danger:Boolean=false,action:()->Unit){
    val primary=if(danger)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
    Row(Modifier.fillMaxWidth().heightIn(min=50.dp).clickable(enabled=enabled,onClick=action).padding(horizontal=18.dp,vertical=10.dp),
        verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(16.dp)){
        Icon(icon,null,tint=if(enabled)primary else MaterialTheme.colorScheme.outline)
        Text(label,color=when { !enabled->MaterialTheme.colorScheme.outline;danger->primary;else->MaterialTheme.colorScheme.onSurface })
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable internal fun MyTracksMenu(selecting:Boolean,canDownload:Boolean,canEdit:Boolean,canRemove:Boolean,active:Int,
    dismiss:()->Unit,download:()->Unit,edit:()->Unit,remove:()->Unit,center:()->Unit,transfer:()->Unit,
    sort:(MusicOrder)->Unit,cabinet:()->Unit){
    var sorting by remember { mutableStateOf(false) }
    ModalBottomSheet(onDismissRequest=dismiss,containerColor=Color.Transparent,dragHandle=null,
        sheetState=rememberModalBottomSheetState(skipPartiallyExpanded=true)){
        Surface(Modifier.fillMaxWidth().padding(8.dp),shape=RoundedCornerShape(18.dp)){
            Column(Modifier.verticalScroll(rememberScrollState()).padding(vertical=8.dp)){
                LibraryAction("Скачать всё",Icons.Outlined.FileDownload,canDownload){dismiss();download()}
                LibraryAction(stringResource(if(selecting)R.string.library_done else R.string.library_select),Icons.Outlined.Edit,canEdit){dismiss();edit()}
                LibraryAction("Удалить скачанные треки",Icons.Outlined.DeleteOutline,canRemove,danger=true){dismiss();remove()}
                HorizontalDivider(Modifier.padding(horizontal=16.dp,vertical=6.dp))
                LibraryAction(stringResource(R.string.library_downloads)+if(active>0)" · "+active else "",Icons.Outlined.Downloading){dismiss();center()}
                LibraryAction(stringResource(R.string.library_import),Icons.Outlined.ImportExport){dismiss();transfer()}
                LibraryAction("Сортировка",Icons.Outlined.Sort){sorting=!sorting}
                if(sorting)MusicOrder.entries.forEach{order->
                    TextButton(modifier=Modifier.fillMaxWidth(),onClick={dismiss();sort(order)}){
                        Text(if(order==MusicOrder.SAVED)"По добавлению" else order.label)
                    }
                }
                LibraryAction("Кабинет артиста",Icons.Outlined.Mic){dismiss();cabinet()}
            }
        }
    }
}

@Composable internal fun CatalogSearch(api:SocialnetApi,query:String,dismiss:()->Unit,play:(List<JSONObject>,Int)->Unit){
    var rows by remember(query){mutableStateOf(emptyList<JSONObject>())}
    var revision by remember{mutableIntStateOf(0)}
    var busy by remember{mutableStateOf(true)}
    var error by remember{mutableStateOf("")}
    LaunchedEffect(query,revision){
        busy=true
        error=""
        try {
            rows=api.request("/search?type=tracks&limit=50&q="+android.net.Uri.encode(query.trim())).objectItems()
        }catch(e:CancellationException){throw e}
        catch(e:Exception){error=mobileOperationError(e)}
        finally{busy=false}
    }
    Dialog(onDismissRequest=dismiss,properties=DialogProperties(usePlatformDefaultWidth=false)){
        Surface(Modifier.fillMaxSize()){
            Column(Modifier.systemBarsPadding()){
                Row(verticalAlignment=Alignment.CenterVertically){
                    IconButton(onClick=dismiss){Icon(Icons.AutoMirrored.Outlined.ArrowBack,"Назад к моим трекам")}
                    Text("Поиск музыки · "+query,Modifier.weight(1f),maxLines=2,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.titleMedium)
                }
                when{
                    busy->LinearProgressIndicator(Modifier.fillMaxWidth())
                    error.isNotBlank()->MangoStatus("Поиск недоступен",error){revision++}
                    rows.isEmpty()->Text("Ничего не найдено",Modifier.padding(20.dp))
                    else->LazyColumn(Modifier.weight(1f)){
                        itemsIndexed(rows){index,track->
                            ListItem(modifier=Modifier.clickable{play(rows,index)},
                                leadingContent={Cover(api,track,Modifier.size(48.dp),emitColor=false)},
                                headlineContent={Text(track.optString("title"),maxLines=1,overflow=TextOverflow.Ellipsis)},
                                supportingContent={Text(track.optString("artist"),maxLines=1,overflow=TextOverflow.Ellipsis)},
                                trailingContent={Icon(Icons.Outlined.PlayArrow,"Включить трек")})
                        }
                    }
                }
            }
        }
    }
}
