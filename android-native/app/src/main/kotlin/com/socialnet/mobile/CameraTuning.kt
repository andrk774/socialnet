package com.socialnet.mobile

import kotlin.math.*

internal enum class ShootMode(val label:String) {
    APERTURE("Диафрагма"), NIGHT("Ночь"), PORTRAIT("Портрет"), PHOTO("Фото"), VIDEO("Видео");

    fun swipe(dx:Float, dy:Float, threshold:Float):ShootMode {
        if (abs(dx) < threshold || abs(dx) <= abs(dy)) return this
        return entries[(ordinal + if (dx < 0) 1 else -1).coerceIn(0, entries.lastIndex)]
    }
}

internal data class StoryFace(val x:Float,val y:Float,val width:Float,val tilt:Float,
    val eyeGap:Float=.38f,val noseX:Float=0f,val noseY:Float=.19f,val trackId:Int?=null)
internal data class CameraPoint(val x:Float=.5f, val y:Float=.5f)
internal data class PhotoTuning(
    val mode:ShootMode=ShootMode.PHOTO,
    val blur:Float=.65f,
    val retouch:Float=.3f,
    val focus:CameraPoint=CameraPoint()
) {
    val needsPerson get() = mode == ShootMode.PORTRAIT || mode == ShootMode.APERTURE
    val processed get() = needsPerson || mode == ShootMode.NIGHT
}

internal fun cameraZoom(current:Float, scale:Float, min:Float, max:Float):Float =
    (current * scale).coerceIn(min,max)

internal fun recordTime(seconds:Int) = "%02d:%02d".format(java.util.Locale.ROOT,seconds/60,seconds%60)

// Confidence map from ML Kit, resampled to the photograph's coordinates.
internal class PersonMap(private val w:Int, private val h:Int, private val data:FloatArray) {
    init { require(w>0 && h>0 && data.size==w*h) }
    val hasSubject = data.any { it > .65f }
    fun confidence(x:Float,y:Float):Float {
        val fx=(x*(w-1)).coerceIn(0f,(w-1).toFloat())
        val fy=(y*(h-1)).coerceIn(0f,(h-1).toFloat())
        val left=fx.toInt()
        val right=min(left+1,w-1)
        val top=fy.toInt()
        val bottom=min(top+1,h-1)
        val dx=fx-left
        val dy=fy-top
        val a=data[top*w+left]*(1-dx)+data[top*w+right]*dx
        val b=data[bottom*w+left]*(1-dx)+data[bottom*w+right]*dx
        return (a*(1-dy)+b*dy).coerceIn(0f,1f)
    }
}

internal object PhotoProcessor {
    private fun rgb(r:Int,g:Int,b:Int) = (255 shl 24) or (r shl 16) or (g shl 8) or b
    private fun blend(a:Int,b:Int,amount:Float):Int {
        if(amount<=0) return a
        if(amount>=1) return b
        val t=(amount*256).toInt()
        val inv=256-t
        val rb=(((a and 0xff00ff)*inv+(b and 0xff00ff)*t) ushr 8) and 0xff00ff
        val g=(((a and 0xff00)*inv+(b and 0xff00)*t) ushr 8) and 0xff00
        return (255 shl 24) or rb or g
    }

    // Two moving sums with replicated edges. Runtime does not grow with the blur radius.
    private fun blur(src:IntArray,out:IntArray,w:Int,h:Int,r:Int) {
        val scratch=IntArray(w*h)
        val n=2*r+1
        fun pass(input:IntArray,dest:IntArray,lines:Int,len:Int,stride:Int,step:Int) {
            for(i in 0 until lines) {
                val start=i*step
                var red=0
                var green=0
                var blue=0
                for(k in -r..r){
                    val v=input[start+k.coerceIn(0,len-1)*stride]
                    red+=(v ushr 16) and 255
                    green+=(v ushr 8) and 255
                    blue+=v and 255
                }
                for(j in 0 until len) {
                    dest[start+j*stride]=rgb(red/n,green/n,blue/n)
                    val added=input[start+min(j+r+1,len-1)*stride]
                    val removed=input[start+max(j-r,0)*stride]
                    red+=((added ushr 16) and 255)-((removed ushr 16) and 255)
                    green+=((added ushr 8) and 255)-((removed ushr 8) and 255)
                    blue+=(added and 255)-(removed and 255)
                }
            }
        }
        pass(src,scratch,h,w,1,w)
        pass(scratch,out,w,h,w,1)
    }

    private val shadows=IntArray(256){ (255.0*(it/255.0).pow(.68)).roundToInt() }

    fun apply(pixels:IntArray,w:Int,h:Int,tuning:PhotoTuning,faces:List<StoryFace>,person:PersonMap?) {
        require(w>0 && h>0 && pixels.size==w*h)
        if(!tuning.processed) return
        val soft=IntArray(w*h)
        val side=min(w,h)
        if(tuning.mode==ShootMode.NIGHT) {
            blur(pixels,soft,w,h,1)
            for(i in pixels.indices) {
                val v=pixels[i]
                val light=(v ushr 8) and 255
                val c=blend(v,soft[i],.32f*(1f-light/255f))
                pixels[i]=rgb(shadows[(c ushr 16) and 255],shadows[(c ushr 8) and 255],shadows[c and 255])
            }
            return
        }
        if(tuning.mode==ShootMode.PORTRAIT && tuning.retouch>0 && faces.isNotEmpty()) {
            blur(pixels,soft,w,h,max(1,side/130))
            for(face in faces) {
                val cx=face.x*w
                val cy=face.y*h+face.width*w*.13f
                val rx=max(1f,face.width*w*.48f)
                val ry=rx*1.25f
                for(y in max(0,(cy-ry).toInt()) until min(h,(cy+ry).toInt()+1)){
                    for(x in max(0,(cx-rx).toInt()) until min(w,(cx+rx).toInt()+1)){
                        val dx=(x-cx)/rx
                        val dy=(y-cy)/ry
                        val falloff=((1-dx*dx-dy*dy)*3).coerceIn(0f,1f)
                        val i=y*w+x
                        // Preserve sharp edges such as eyes and eyebrows.
                        val delta=abs(((pixels[i] ushr 8) and 255)-((soft[i] ushr 8) and 255))
                        pixels[i]=blend(pixels[i],soft[i],tuning.retouch*falloff*(1-delta/35f).coerceIn(0f,1f))
                    }
                }
            }
        }
        if(tuning.blur<=0) return
        val subject=person?.takeIf{it.hasSubject}
        if(subject==null && tuning.mode==ShootMode.PORTRAIT) return
        val radius=max(1,(side*.035f*tuning.blur).roundToInt())
        blur(pixels,soft,w,h,radius)
        for(y in 0 until h) for(x in 0 until w){
            val i=y*w+x
            val keep=if(subject!=null) {
                ((subject.confidence(x.toFloat()/w,y.toFloat()/h)-.15f)/.7f).coerceIn(0f,1f)
            } else {
                // Without a person, aperture mode keeps a soft-edged region around the tap.
                val dx=(x-tuning.focus.x*w)/side
                val dy=(y-tuning.focus.y*h)/side
                ((.15f-dx*dx-dy*dy)*10).coerceIn(0f,1f)
            }
            pixels[i]=blend(pixels[i],soft[i],(1-keep)*min(1f,tuning.blur*3))
        }
    }
}
