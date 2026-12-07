package com.socialnet.mobile

internal fun crossfadeWindow(durationMs:Int,seconds:Int)=minOf(seconds.coerceIn(0,12)*1000,(durationMs/2).coerceAtLeast(0))
internal fun crossfadeFraction(positionMs:Int,durationMs:Int,windowMs:Int):Float = if(windowMs<=0)0f else ((positionMs-(durationMs-windowMs)).toFloat()/windowMs).coerceIn(0f,1f)
