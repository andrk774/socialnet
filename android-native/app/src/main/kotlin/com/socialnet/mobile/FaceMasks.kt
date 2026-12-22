package com.socialnet.mobile

import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Path
import kotlin.math.*

import androidx.core.graphics.PathParser

// Paths are immutable once constructed. Parse only the selected masks and visible tiles.
internal class MaskShape(val color: Int, data: String, val stroke: Float, val mirror: Boolean) {
    val path = requireNotNull(PathParser.createPathFromPathData(data)).apply {
        fillType = Path.FillType.EVEN_ODD
    }
}

private val artCache by lazy { object : android.util.LruCache<String, List<MaskShape>>(20) {
    override fun create(key: String): List<MaskShape> = maskArt(key)
} }

private fun drawArt(c: Canvas, p: Paint, shapes: List<MaskShape>) {
    c.save()
    c.scale(.01f,.01f)
    for (shape in shapes) {
        p.color = shape.color
        p.style = if (shape.stroke > 0f) Paint.Style.STROKE else Paint.Style.FILL
        p.strokeWidth = shape.stroke
        c.drawPath(shape.path,p)
        if (shape.mirror) {
            c.save()
            c.scale(-1f,1f)
            c.drawPath(shape.path,p)
            c.restore()
        }
    }
    c.restore()
}

// Points are in the upright preview or photo, with Y increasing downwards.
// All offsets after rotation are in face widths, independent of image aspect.
internal fun maskAnchor(width:Int, height:Int, faceWidth:Float, fallback:CameraPoint,
                        angle:Float, left:CameraPoint?, right:CameraPoint?, nose:CameraPoint?):StoryFace {
    val w=faceWidth.coerceAtLeast(1f)
    val eyes=left!=null && right!=null && abs(left.x-right.x)>w*.12f
    val center=if(eyes) CameraPoint((left!!.x+right!!.x)/2f,(left.y+right.y)/2f) else fallback
    val rotation=if(eyes) atan((left!!.y-right!!.y)/(left.x-right.x)) else Math.toRadians(angle.toDouble()).toFloat()
    val gap=if(eyes) (hypot(left!!.x-right!!.x,left.y-right.y)/w).coerceIn(.24f,.56f) else .38f
    val dx=((nose?.x ?: center.x)-center.x)/w
    val dy=((nose?.y ?: center.y)-center.y)/w
    return StoryFace(center.x/width,center.y/height,w/width,Math.toDegrees(rotation.toDouble()).toFloat(),
        gap, (dx*cos(rotation)+dy*sin(rotation)).coerceIn(-.23f,.23f),
        if(nose==null) .19f else (dy*cos(rotation)-dx*sin(rotation)).coerceIn(.08f,.35f))
}

private const val ink=0xff241e34.toInt()
private const val coral=0xffff799b.toInt()
private const val gold=0xffffd272.toInt()
private const val ivory=0xfffff5e6.toInt()

// Canvas origin is the midpoint of the eyes, already rotated to the head.
internal fun drawFaceMask(c:Canvas,p:Paint,id:String,f:StoryFace) {
    val shapes = artCache.get(id).orEmpty()
    if (shapes.isNotEmpty()) return drawArt(c,p,shapes)
    val eye=f.eyeGap/2
    fun fill(color:Int) { p.color=color; p.style=Paint.Style.FILL }
    fun stroke(color:Int,size:Float=.02f) { p.color=color; p.strokeWidth=size; p.style=Paint.Style.STROKE }
    fun star(x:Float,y:Float,r:Float,color:Int) {
        fill(color)
        c.drawPath(Path().apply {
            moveTo(x,y-r);lineTo(x+r*.3f,y-r*.3f);lineTo(x+r,y)
            lineTo(x+r*.3f,y+r*.3f);lineTo(x,y+r);lineTo(x-r*.3f,y+r*.3f)
            lineTo(x-r,y);lineTo(x-r*.3f,y-r*.3f);close()
        },p)
    }
    for(side in listOf(-1f,1f)){
        c.save()
        c.scale(side,1f)
        when(id) {
            "hero","carnival","butterfly" -> {
                val wing=Path().apply {
                    fillType=Path.FillType.EVEN_ODD
                    moveTo(0f,-.07f)
                    when(id){
                        "hero" -> {lineTo(.46f,-.21f);lineTo(.42f,.09f);lineTo(.18f,.15f)}
                        "butterfly" -> {
                            cubicTo(.28f,-.46f,.84f,-.49f,.43f,.025f)
                            cubicTo(.61f,.23f,.28f,.4f,.08f,.13f)
                        }
                        else -> {
                            cubicTo(.18f,-.29f,.38f,-.11f,.56f,-.29f)
                            cubicTo(.52f,.09f,.41f,.23f,.12f,.12f)
                        }
                    }
                    lineTo(0f,.18f);close()
                    addOval(eye-.119f,-.067f,eye+.119f,.069f,Path.Direction.CW)
                }
                fill(when(id){"hero" -> 0xf5234ba6.toInt(); "butterfly" -> 0xd28e3fb8.toInt(); else -> 0xed145c64.toInt()})
                c.drawPath(wing,p)
                stroke(if(id=="hero") 0xff7dd9ff.toInt() else gold,.012f)
                c.drawPath(wing,p)
                if(id=="butterfly"){
                    fill(coral);c.drawOval(.28f,-.275f,.445f,-.135f,p)
                    fill(ivory);c.drawCircle(.32f,.16f,.052f,p)
                    stroke(ink,.012f);c.drawLine(0f,-.05f,.08f,-.22f,p)
                }else if(id=="carnival") star(.405f,-.068f,.058f,gold)
            }
            "round","neon" -> {
                val rim=if(id=="round") gold else if(side<0) 0xff4ceaff.toInt() else 0xffff58d9.toInt()
                val radius=eye*.88f
                fill(0x66353057);c.drawCircle(eye,0f,radius,p)
                stroke(rim,.028f);c.drawCircle(eye,0f,radius,p)
                c.drawLine(0f,0f,eye-radius,0f,p);c.drawLine(eye+radius,0f,.48f,-.035f,p)
                stroke(ivory,.012f);c.drawLine(eye-.05f,-.02f,eye+.015f,-.085f,p)
            }
            "panther","puppy","panda","bunny","fox" -> {
                val fur=when(id){"fox"->0xffed712d.toInt();"puppy"->0xff96522f.toInt();"bunny"->ivory;else->ink}
                fill(fur)
                when(id){
                    "bunny","puppy"->{
                        val top=if(id=="bunny")-.99f else -.49f
                        val bottom=if(id=="bunny")-.29f else .12f
                        val mid=if(id=="bunny").26f else .5f
                        c.drawOval(mid-.13f,top,mid+.13f,bottom,p)
                        fill(if(id=="bunny")coral else 0xffc07a49.toInt())
                        c.drawOval(mid-.065f,top+.09f,mid+.065f,bottom-.04f,p)
                    }
                    "panda"->{
                        c.drawCircle(.345f,-.44f,.164f,p)
                        c.drawOval(eye-.157f,-.15f,eye+.157f,.155f,
                            p.apply { color=0x95221e2f.toInt() })
                        star(eye+.09f,-.09f,.04f,ivory)
                    }
                    else->{
                        c.drawPath(Path().apply {
                            moveTo(.105f,-.34f);quadTo(.33f,-.64f,.49f,-.69f)
                            lineTo(.495f,-.225f);close()
                        },p)
                        fill(if(id=="fox")ivory else coral)
                        c.drawPath(Path().apply {
                            moveTo(.26f,-.36f);lineTo(.441f,-.56f);lineTo(.44f,-.313f);close()
                        },p)
                        if(id=="fox"){
                            fill(0xe5f57d37.toInt())
                            c.drawPath(Path().apply {
                                moveTo(.02f,-.07f);quadTo(.24f,-.29f,.5f,-.15f)
                                lineTo(.43f,.18f);lineTo(.29f,.135f);lineTo(.405f,-.06f)
                                quadTo(.19f,-.15f,.02f,.04f);close()
                            },p)
                        }
                    }
                }
                if(id=="panther" || id=="bunny"){
                    stroke(if(id=="panther")ink else ivory,.014f)
                    for(k in -1..1) c.drawLine(.14f,f.noseY+.03f+k*.033f,.48f,f.noseY+.035f+k*.10f,p)
                }
                if(id=="puppy"){fill(0xacfde5b8.toInt());c.drawCircle(f.noseX*side+.069f,f.noseY+.05f,.094f,p)}
            }
            "tiger" -> {
                fill(0xffee8b36.toInt())
                c.drawCircle(.36f,-.42f,.17f,p)
                fill(ink);c.drawCircle(.36f,-.42f,.10f,p)
                for (i in 0..2) {
                    val y=.04f+i*.085f
                    c.drawPath(Path().apply{moveTo(.48f,y);lineTo(.28f+i*.035f,y+.045f);lineTo(.47f,y+.06f);close()},p)
                }
                fill(ink);c.drawCircle(f.noseX*side,f.noseY,.053f,p)
            }
            "halo" -> {
                if(side>0) {
                    stroke(0x60ffde58,.09f);c.drawOval(-.42f,-.74f,.42f,-.54f,p)
                    stroke(0xfffff8c0.toInt(),.042f);c.drawOval(-.42f,-.74f,.42f,-.54f,p)
                }
                star(.395f,-.27f,.066f,gold)
            }
            "robot" -> {
                if(side>0) {
                    fill(0xdd172647.toInt());c.drawRoundRect(-.52f,-.15f,.52f,.15f,.08f,.08f,p)
                    stroke(0xff4de8ff.toInt(),.025f);c.drawRoundRect(-.52f,-.15f,.52f,.15f,.08f,.08f,p)
                    for (i in -5..5)c.drawLine(i*.08f,-.035f,i*.08f,.035f,p)
                }
            }
            "party" -> {
                if(side>0) {
                    fill(0xff9458e8.toInt())
                    c.drawPath(Path().apply{moveTo(-.29f,-.34f);lineTo(.29f,-.34f);lineTo(0f,-.94f);close()},p)
                    stroke(gold,.052f);c.drawLine(-.205f,-.47f,.145f,-.59f,p)
                    fill(coral);c.drawCircle(0f,-.94f,.073f,p)
                }
                star(.4f,.14f,.058f,coral)
            }
            "flower" -> {
                for(i in 0..2){
                    if(i==0&&side<0)continue
                    val x=i*.19f;val y=-.42f+i*i*.032f
                    fill(if(i%2==0)coral else ivory)
                    for(j in 0..4)c.drawCircle(x+cos(j*1.257f)*.064f,y+sin(j*1.257f)*.064f,.048f,p)
                    fill(gold);c.drawCircle(x,y,.042f,p)
                }
            }
            "pirate" -> if(side>0){
                stroke(ink,.036f);c.drawLine(-.48f,-.31f,.48f,.09f,p)
                fill(ink);c.drawOval(eye-.155f,-.11f,eye+.155f,.145f,p)
                star(eye,.012f,.068f,ivory)
            }
            "reef" -> {
                // Two translucent lenses and the bridge of a diving mask.
                fill(0x443adbd5)
                c.drawRoundRect(0f,-.15f,eye+.20f,.14f,.10f,.10f,p)
                stroke(0xff146d75.toInt(),.036f)
                c.drawRoundRect(0f,-.15f,eye+.20f,.14f,.10f,.10f,p)
                stroke(ivory,.012f)
                c.drawLine(eye+.06f,-.08f,eye+.11f,-.02f,p)
                c.drawCircle(.39f,-.25f,.046f,p)
                c.drawCircle(.32f,-.33f,.021f,p)
            }
            "orbit" -> {
                stroke(0xffa9ddff.toInt(),.011f)
                c.drawLine(.145f,.11f,.255f,.19f,p)
                c.drawLine(.255f,.19f,.42f,.09f,p)
                star(.145f,.11f,.034f,ivory)
                star(.255f,.19f,.045f,gold)
                star(.42f,.09f,.028f,ivory)
                fill(0xff9077ee.toInt())
                c.drawCircle(.35f,-.23f,.065f,p)
                stroke(gold,.013f)
                c.drawOval(.24f,-.25f,.46f,-.21f,p)
            }
            "crystal" -> {
                for (i in 0..2) {
                    val x = .09f+i*.126f
                    val y = -.24f+i*.026f
                    fill(if(i==1) 0xdf579df6.toInt() else 0xdfa48cf9.toInt())
                    c.drawPath(Path().apply {
                        moveTo(x,y-.13f);lineTo(x+.065f,y);lineTo(x,y+.073f)
                        lineTo(x-.065f,y);close()
                    },p)
                    fill(0x96ffffff.toInt())
                    c.drawPath(Path().apply {
                        moveTo(x,y-.13f);lineTo(x,y);lineTo(x-.065f,y);close()
                    },p)
                }
                star(.39f,.11f,.04f,ivory)
            }
            "stars" -> {
                star(.315f,.136f,.082f,gold);star(.415f,.074f,.038f,ivory);star(.21f,.208f,.041f,coral)
            }
            "blush" -> {
                fill(0x66ff758a);c.drawOval(.135f,.087f,.45f,.24f,p)
                fill(0xc580452e.toInt())
                for(i in 0..6) c.drawCircle(.145f+i*.042f,.132f+((i*5)%7)*.012f,if(i%3==0).014f else .009f,p)
            }
        }
        c.restore()
    }
    if(id in listOf("panther","bunny","panda","fox","puppy")){
        c.save();c.translate(f.noseX,f.noseY)
        fill(if(id=="panther"||id=="bunny")coral else ink)
        c.drawPath(Path().apply {
            moveTo(0f,.056f);cubicTo(-.17f,-.046f,-.032f,-.049f,0f,-.04f)
            cubicTo(.032f,-.049f,.17f,-.046f,0f,.056f);close()
        },p)
        fill(ivory);c.drawOval(-.048f,-.026f,-.018f,-.011f,p)
        c.restore()
    }
}

/** Stabilise landmarks only between adjacent preview frames of the same face. */
internal fun steadyMasks(previous:List<StoryFace>, current:List<StoryFace>):List<StoryFace> {
    if(previous.isEmpty() || current.isEmpty()) return current
    return current.map { f ->
        val old = f.trackId?.let { id -> previous.firstOrNull { it.trackId == id } }
            ?: return@map f
        val delta = hypot(old.x - f.x, old.y - f.y)
        val turn = (f.tilt - old.tilt + 540f) % 360f - 180f
        if (delta > .085f || abs(turn) > 32f || abs(f.width-old.width) > .065f) return@map f
        val amount = (.32f + 7f*delta + .018f*abs(turn)).coerceAtMost(1f)
        fun mix(a:Float,b:Float) = a + (b-a)*amount
        f.copy(x=mix(old.x,f.x), y=mix(old.y,f.y), width=mix(old.width,f.width),
            tilt=(old.tilt + turn*amount + 540f) % 360f - 180f,
            eyeGap=mix(old.eyeGap,f.eyeGap),noseX=mix(old.noseX,f.noseX),noseY=mix(old.noseY,f.noseY))
    }
}
