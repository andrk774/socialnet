package com.socialnet.mobile

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.*
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import java.util.Locale
import kotlin.math.*

private val mint = Color(0xFF9AF1D6)
private val dim = Color(0xFFBDC9CB)
private fun gainLabel(gain:Int):String =
    if (gain == 0) "0 дБ" else String.format(Locale.forLanguageTag("ru"), "%+.1f дБ", gain/100f)

@Composable private fun FrequencyCurve(points:List<Pair<Int,Int>>, enabled:Boolean) {
    val bands = points.filter { it.first > 0 }.sortedBy { it.first }
    if (bands.isEmpty()) return
    val color = if (enabled) mint else dim
    val scale = max(600, bands.maxOf { abs(it.second) })
    val low = ln(minOf(60, bands.first().first).toFloat())
    val high = ln(maxOf(14000, bands.last().first).toFloat())
    val summary = bands.joinToString { (hz, gain) -> "$hz Гц, "+gainLabel(gain) }
    Canvas(Modifier.fillMaxWidth().height(98.dp).padding(horizontal=5.dp,vertical=8.dp)
        .semantics { contentDescription=summary }) {
        fun x(hz: Int) = size.width * (ln(hz.toFloat())-low)/(high-low)
        fun y(gain: Int) = size.height * (.5f - .46f * gain / scale)
        for (i in 0..4) {
            val row = size.height * i / 4
            drawLine(Color.White.copy(if(i==2) .24f else .08f), Offset(0f,row),Offset(size.width,row))
        }
        val curve = Path()
        val fill = Path().apply { moveTo(0f,size.height) }
        bands.forEachIndexed { i,(hz,gain) ->
            val pos = x(hz)
            drawLine(Color.White.copy(.08f),Offset(pos,0f),Offset(pos,size.height))
            if(i==0) curve.moveTo(pos,y(gain)) else curve.lineTo(pos,y(gain))
            fill.lineTo(pos,y(gain))
        }
        fill.lineTo(size.width,size.height)
        fill.close()
        drawPath(fill,Brush.verticalGradient(listOf(color.copy(.28f),color.copy(.01f))))
        drawPath(curve,color,style=Stroke(2.5.dp.toPx(),join=StrokeJoin.Round))
        bands.forEach { (hz,gain) ->
            val center=Offset(x(hz),y(gain))
            drawCircle(color,4.dp.toPx(),center)
            drawCircle(Color(0xFF193538),2.dp.toPx(),center)
        }
    }
    Row(Modifier.fillMaxWidth(), horizontalArrangement=Arrangement.SpaceBetween) {
        for (label in listOf("Бас","Середина","Высокие")) Text(label,color=dim,style=MaterialTheme.typography.labelSmall)
    }
}

@Composable
fun MusicEqualizerControls(session: MusicSession) {
    val mode = MusicEqualizer.preset(session.eqMode)
    val presets = remember { listOf(MusicEqualizer.CUSTOM to "Свой режим") + MusicEqualizer.presets.map { it.id to it.title } }
    val scroll = rememberLazyListState()
    LaunchedEffect(session.eqMode) {
        val index = presets.indexOfFirst { it.first == session.eqMode }
        if (index >= 0 && scroll.layoutInfo.visibleItemsInfo.none { it.index==index && it.offset>=0 &&
            it.offset+it.size<=scroll.layoutInfo.viewportEndOffset }) scroll.scrollToItem(index)
    }
    Spacer(Modifier.height(14.dp))
    Column(Modifier.fillMaxWidth().background(Brush.linearGradient(
        listOf(Color(0xFF183D3B),Color(0xFF1D2C37))), RoundedCornerShape(22.dp)).padding(16.dp)) {
        Row(verticalAlignment=Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(mode?.title ?: "Свой режим",color=Color.White,style=MaterialTheme.typography.titleLarge,fontWeight=FontWeight.Bold)
                Text(if(!session.eqRequested)"Выключен" else if(session.eqEnabled)"Включён" else "Предпросмотр",
                    color=if(session.eqEnabled)mint else dim,style=MaterialTheme.typography.labelMedium)
            }
            Switch(checked=session.eqRequested,onCheckedChange=session::equalize,
                colors=SwitchDefaults.colors(checkedTrackColor=mint,checkedThumbColor=Color(0xFF193538)),
                modifier=Modifier.semantics{contentDescription="Эквалайзер"})
        }
        FrequencyCurve(session.equalizerCurve,session.eqRequested)
    }
    LazyRow(state=scroll, horizontalArrangement=Arrangement.spacedBy(8.dp), contentPadding=PaddingValues(vertical=10.dp)) {
        items(presets,key={it.first}) { (id,title) ->
            val selected=session.eqMode==id
            FilterChip(selected=selected, onClick={session.selectEqualizer(id)},
                label={Text(title)},shape=RoundedCornerShape(20.dp),
                leadingIcon=if(selected){{Icon(Icons.Default.Check,null,Modifier.size(16.dp))}}else null,
                colors=FilterChipDefaults.filterChipColors(selectedContainerColor=mint,
                    selectedLabelColor=Color(0xFF102B29),selectedLeadingIconColor=Color(0xFF102B29),labelColor=Color.White))
        }
    }
    Text(mode?.description ?: "Настройте частоты по своему вкусу.", color=dim,style=MaterialTheme.typography.bodyMedium)
    if(session.eqStatus.isNotBlank() || session.bands.isEmpty()) {
        Text(session.eqStatus.ifBlank { "Начните воспроизведение, чтобы настроить частоты." },
            Modifier.padding(vertical=12.dp),color=dim,style=MaterialTheme.typography.bodySmall)
    }
    if(session.bands.isNotEmpty()) Column(Modifier.padding(top=14.dp).fillMaxWidth()
        .background(Color(0xFF282D30),RoundedCornerShape(18.dp)).padding(horizontal=16.dp,vertical=12.dp)) {
        session.bands.forEachIndexed { index, (hz,gain) ->
            val level=gainLabel(gain)
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween) {
                Text("$hz Гц",color=Color.White,style=MaterialTheme.typography.bodyMedium)
                Text(level,color=mint,style=MaterialTheme.typography.labelLarge)
            }
            Slider(modifier=Modifier.semantics { contentDescription="Частота $hz Гц"; stateDescription=level },
                value=gain.toFloat(), onValueChange={session.band(index,it.roundToInt())},
                onValueChangeFinished=session::saveEqualizerCustom,
                valueRange=session.eqMinimum.toFloat()..session.eqMaximum.toFloat(),
                enabled=session.eqEnabled && session.eqMinimum<session.eqMaximum,
                colors=SliderDefaults.colors(thumbColor=mint,activeTrackColor=mint,inactiveTrackColor=Color(0xFF49565B)))
        }
    }
    TextButton(onClick={session.selectEqualizer("flat")}, modifier=Modifier.fillMaxWidth()) {
        Text("Вернуть ровный звук", color=mint)
    }
}
