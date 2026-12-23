package com.socialnet.mobile

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Shader
import android.util.LruCache
import kotlin.math.abs
import kotlin.math.roundToInt

internal enum class MaskLook(val key: String, val label: String) {
    VOLUME("volume", "Объёмные"), CARTOON("cartoon", "Мультяшные"), NATURAL("natural", "Реалистичные");
    companion object {
        fun fromKey(key: String?) = entries.firstOrNull { it.key == key } ?: VOLUME
    }
}
internal fun savedMaskLook(context: Context) = MaskLook.fromKey(
    context.getSharedPreferences("story-art", Context.MODE_PRIVATE).getString("mask-look", null)
)
internal fun saveMaskLook(context: Context, look: MaskLook) {
    context.getSharedPreferences("story-art", Context.MODE_PRIVATE).edit().putString("mask-look", look.key).apply()
}
private val animalIds = setOf("cat","fox","puppy","panda","bunny","tiger","panther","koala","raccoon","deer","owl","bear","mouse","bat","frog","wolf")
private val fabricIds = setOf("beret","cowboy","wizard","captain","beanie","pirate")
private val metalIds = setOf("crown","glasses","round","aviator","robot","pilot","headphones")

private fun tint(color: Int, light: Float = 0f, saturation: Float = 1f): Int {
    val r = Color.red(color); val g = Color.green(color); val b = Color.blue(color)
    val gray = .2126f*r + .7152f*g + .0722f*b
    fun channel(value: Int) = ((gray+(value-gray)*saturation)*(1-abs(light)) + if(light>0)255*light else 0f).roundToInt().coerceIn(0,255)
    return Color.argb(Color.alpha(color), channel(r), channel(g), channel(b))
}
private class Material(val shader: Shader?, val color: Int, val light: Path, val dark: Path)
private val materials = object : LruCache<String,List<Material>>(24) {}

private fun material(id: String, look: MaskLook, shapes: List<MaskShape>): List<Material> = synchronized(materials) {
    val key = id+":"+look.key
    materials.get(key) ?: shapes.mapIndexed { index, shape ->
        val natural = look == MaskLook.NATURAL
        val saturation = if(natural).7f else .96f
        val stops = if(natural && id in metalIds) floatArrayOf(0f,.3f,.46f,.54f,1f) else floatArrayOf(0f,.45f,1f)
        val lights = if(natural && id in metalIds) floatArrayOf(.36f,-.12f,.25f,-.21f,.08f)
            else if(natural) floatArrayOf(.17f,.01f,-.27f) else floatArrayOf(.34f,.05f,-.24f)
        val shader = if(look == MaskLook.CARTOON)null else LinearGradient(-42f,-65f,35f,42f,
            lights.map { tint(shape.color,it,saturation) }.toIntArray(),stops,Shader.TileMode.CLAMP)
        val light = Path(); val dark = Path()
        if(natural && shape.stroke==0f && (id in animalIds || id in fabricIds)) {
            for(n in 0 until 420) {
                val x = ((n*29.37+index*13)%137-68).toFloat(); val y = ((n*47.13+index*7)%147-98).toFloat()
                val path = if(n%3!=0)light else dark
                path.moveTo(x,y)
                if(id in animalIds)path.quadTo(x+1.5f,y+2f,x+2.4f,y+4.4f) else path.lineTo(x+3.2f,y+1.2f)
            }
        }
        Material(shader, tint(shape.color,.03f,1.18f),light,dark)
    }.also { materials.put(key,it) }
}

// All masks use the same contours in Android and web, with stable materials.
// Texture paths and gradients are cached; there is no random noise per frame.
internal fun drawMaskArt(c: Canvas, p: Paint, id: String, look: MaskLook, shapes: List<MaskShape>) {
    val art = material(id,look,shapes)
    c.save()
    c.translate(0f,when(id){"cat","crown","hearts" -> -.41f; "aurora" -> .09f; else -> 0f})
    c.scale(.01f,.01f)
    p.strokeJoin=Paint.Join.ROUND; p.strokeCap=Paint.Cap.ROUND
    shapes.forEachIndexed { index, shape ->
        val m = art[index]
        fun paint() {
            p.shader=null; p.color=shape.color
            p.style=if(shape.stroke>0)Paint.Style.STROKE else Paint.Style.FILL
            p.strokeWidth=shape.stroke*(if(look==MaskLook.CARTOON)1.12f else 1f)
            if(shape.stroke==0f && look==MaskLook.VOLUME) {
                c.save();c.translate(.6f,1.4f);p.color=tint(shape.color,-.4f);c.drawPath(shape.path,p);c.restore()
            }
            p.shader=m.shader;p.color=if(look==MaskLook.CARTOON)m.color else Color.WHITE
            c.drawPath(shape.path,p)
            p.shader=null
            if(shape.stroke==0f) {
                p.style=Paint.Style.STROKE
                if(look==MaskLook.CARTOON){p.color=0xc9292338.toInt();p.strokeWidth=.85f;c.drawPath(shape.path,p)}
                else {
                    c.save();c.clipPath(shape.path)
                    c.save();c.translate(-.5f,-.7f);p.color=if(look==MaskLook.VOLUME)0x60fff9ee else 0x30fff9ee;p.strokeWidth=1.5f;c.drawPath(shape.path,p);c.restore()
                    if(look==MaskLook.NATURAL){
                        p.strokeWidth=if(id in animalIds).38f else .3f
                        p.color=0x21fff5e5;c.drawPath(m.light,p);p.color=0x290d1523;c.drawPath(m.dark,p)
                    }
                    c.restore()
                }
            }
        }
        paint()
        if(shape.mirror){c.save();c.scale(-1f,1f);paint();c.restore()}
    }
    p.shader=null;p.style=Paint.Style.FILL
    c.restore()
}
