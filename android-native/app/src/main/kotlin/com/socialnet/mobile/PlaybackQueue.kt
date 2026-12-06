package com.socialnet.mobile

internal fun movedPlaybackIndex(current:Int,from:Int,to:Int):Int=when{
 current==from->to
 from<current&&to>=current->current-1
 from>current&&to<=current->current+1
 else->current
}
internal fun followingTrackIndex(size:Int,index:Int,repeatAll:Boolean):Int=when{
 size<=0->-1
 index+1<size->index+1
 repeatAll->0
 else->-1
}

// Unique identities prevent repeats even if a queue contains the same track twice.
internal fun unplayedTrackIndices(ids:List<String>,current:Int,played:Set<String>):List<Int>{
 val seen=played.toMutableSet();ids.getOrNull(current)?.let{seen.add(it)}
 return ids.indices.filter{seen.add(ids[it])}
}
