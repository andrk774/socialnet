package com.socialnet.mobile

import android.view.accessibility.AccessibilityManager
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext

/** Leave system Back/Home edge gestures and TalkBack exploration to Android. */
internal fun playerGestureStartAllowed(x:Float,y:Float,width:Float,height:Float,edge:Float):Boolean =
    width>2*edge && height>2*edge && x>=edge && x<=width-edge && y>=edge && y<=height-edge

@Composable internal fun touchExplorationActive():Boolean {
    val manager=LocalContext.current.getSystemService(AccessibilityManager::class.java)
    var enabled by remember(manager){mutableStateOf(manager.isTouchExplorationEnabled)}
    DisposableEffect(manager) {
        val listener=AccessibilityManager.TouchExplorationStateChangeListener { enabled=it }
        manager.addTouchExplorationStateChangeListener(listener)
        onDispose { manager.removeTouchExplorationStateChangeListener(listener) }
    }
    return enabled
}
