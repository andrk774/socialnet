package com.socialnet.mobile

import android.content.Context
import android.graphics.Paint
import android.graphics.Path
import android.os.*
import android.print.*
import android.print.pdf.PrintedPdfDocument
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.unit.dp
import java.io.FileOutputStream
import org.json.JSONObject
import kotlin.math.roundToInt

@Composable
internal fun AtlasProfile(route:JSONObject) {
    val profile=remember(route){route.objectItems("profile").filter{it.optDouble("d").isFinite() && it.optDouble("e").isFinite()}}
    if(profile.size<2)return
    val min=profile.minOf{it.optDouble("e")}
    val max=profile.maxOf{it.optDouble("e")}
    val dx=profile.maxOf{it.optDouble("d")}.coerceAtLeast(1.0)
    val dy=(max-min).coerceAtLeast(1.0)
    val color=MaterialTheme.colorScheme.primary
    Text("Высота · "+min.roundToInt()+"–"+max.roundToInt()+" м",style=MaterialTheme.typography.titleMedium)
    Canvas(Modifier.fillMaxWidth().height(88.dp).padding(4.dp)) {
        fun xy(p:JSONObject)=Offset((p.getDouble("d")/dx*size.width).toFloat(),
            ((1-(p.getDouble("e")-min)/dy)*size.height).toFloat())
        val area=androidx.compose.ui.graphics.Path().apply{
            moveTo(0f,size.height)
            profile.forEach{val p=xy(it);lineTo(p.x,p.y)}
            lineTo(size.width,size.height)
            close()
        }
        drawPath(area,color.copy(alpha=.13f))
        for(i in 1 until profile.size)drawLine(color,xy(profile[i-1]),xy(profile[i]),2.dp.toPx())
    }
}

internal fun printAtlas(context:Context,route:JSONObject,event:JSONObject?=null) {
    val name=(event?:route).getString("title")
    val manager=context.getSystemService(Context.PRINT_SERVICE) as PrintManager
    manager.print(name, object:PrintDocumentAdapter() {
        private lateinit var attributes:PrintAttributes
        override fun onLayout(oldAttributes:PrintAttributes?,newAttributes:PrintAttributes,cancellationSignal:CancellationSignal,
                              callback:LayoutResultCallback,extras:Bundle?) {
            if(cancellationSignal.isCanceled){callback.onLayoutCancelled();return}
            attributes=newAttributes
            val pdf=PrintDocumentInfo.Builder("SocialNet-route.pdf").setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).setPageCount(1).build()
            callback.onLayoutFinished(pdf,oldAttributes!=newAttributes)
        }

        override fun onWrite(pages:Array<out PageRange>,destination:ParcelFileDescriptor,cancellationSignal:CancellationSignal,
                             callback:WriteResultCallback) {
            if(cancellationSignal.isCanceled){callback.onWriteCancelled();return}
            try {
                val doc=PrintedPdfDocument(context,attributes)
                try {
                    val page=doc.startPage(0)
                    val canvas=page.canvas
                    val w=doc.pageContentRect.width()
                    val h=doc.pageContentRect.height()
                    val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize=16f }
                    canvas.drawText(name.take(paint.breakText(name,true,w-10f,null)),5f,20f,paint)
                    paint.textSize=11f
                    if(event!=null) {
                        val qr=hikeQrBitmap(event.getLong("id"))
                        canvas.drawBitmap(qr,null,android.graphics.Rect(w-80,24,w,104),null)
                        canvas.drawText(localTravelTime(event.optString("starts_at")),5f,40f,paint)
                        val location=listOf("place","meeting_point").map{event.optString(it)}.filter{it.isNotBlank()}.joinToString(" · ")
                        canvas.drawText(location.take(paint.breakText(location,true,w-95f,null)),5f,58f,paint)
                        if(!event.isNull("control_at")) canvas.drawText("Контрольный срок · "+localTravelTime(event.getString("control_at")),5f,76f,paint)
                    }
                    if(route.has("distance_m"))canvas.drawText(route.atlasStats(),5f,if(event!=null)95f else 40f,paint)
                    val lines=route.atlasLines()
                    val fit=fitAtlas(lines.flatten())
                    val scale=fit.width.toDouble()*minOf(w,h/2-80)
                    val path=Path()
                    for(line in lines) for((i,point) in line.withIndex()) {
                        val x=(w/2+wrapAtlas(point.x-fit.center.x)*scale).toFloat()
                        val y=(h*.37+(point.y-fit.center.y)*scale).toFloat()
                        if(i==0)path.moveTo(x,y) else path.lineTo(x,y)
                    }
                    paint.style=Paint.Style.STROKE
                    paint.strokeWidth=2f
                    canvas.drawPath(path,paint)
                    paint.style=Paint.Style.FILL
                    var y=if(lines.isEmpty())120f else h*.62f
                    val notes=(event?:route).objectItems("notices").map{"! "+it.optString("title")}+
                        event?.optString("gear").orEmpty().lineSequence().filter{it.isNotBlank()}.map{"□ "+it}.toList()+
                        route.objectItems("waypoints").map{it.optString("name")+"  "+it.atlasPoint()?.label}
                    for(note in notes) {
                        if(y>h-25)break
                        canvas.drawText(note.take(paint.breakText(note,true,w-10f,null)),5f,y,paint)
                        y+=15
                    }
                    canvas.drawText("SocialNet · схема маршрута · север вверху",5f,h-6f,paint)
                    doc.finishPage(page)
                    FileOutputStream(destination.fileDescriptor).use { doc.writeTo(it) }
                } finally { doc.close() }
                if(cancellationSignal.isCanceled)callback.onWriteCancelled() else callback.onWriteFinished(arrayOf(PageRange(0,0)))
            } catch(_:Exception){callback.onWriteFailed("Не удалось подготовить схему маршрута")}
        }
    }, PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
}
