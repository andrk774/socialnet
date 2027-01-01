package com.socialnet.mobile

internal val coverModes = linkedMapOf("glow" to "Сияние","vinyl" to "Винил","pan" to "Панорама","off" to "Без движения")
internal val lockButtons = linkedMapOf("shuffle" to "Перемешать","repeat" to "Повтор","close" to "Закрыть")
internal fun coverMode(value:String?) = value?.takeIf { it in coverModes } ?: "glow"
internal fun lockButton(value:String?) = value?.takeIf { it in lockButtons } ?: "shuffle"
internal data class MusicButtons(val saved:Boolean, val mode:String, val shuffle:Boolean, val all:Boolean, val one:Boolean)
