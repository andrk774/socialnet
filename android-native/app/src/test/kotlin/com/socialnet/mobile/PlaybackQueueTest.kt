package com.socialnet.mobile
import org.junit.Assert.assertEquals
import org.junit.Test
class PlaybackQueueTest {
 @Test fun shuffleSkipsAlreadyPlayedAndDuplicateIdentities(){assertEquals(listOf(2,4),unplayedTrackIndices(listOf("a","b","c","c","d"),1,setOf("a")));assertEquals(emptyList<Int>(),unplayedTrackIndices(listOf("a","b","a"),1,setOf("a","b")));assertEquals(listOf(1),unplayedTrackIndices(listOf("a","b"),0,emptySet()))}
 @Test fun movingPreservesCurrentOccurrence(){assertEquals(3,movedPlaybackIndex(1,1,3));assertEquals(1,movedPlaybackIndex(2,0,3));assertEquals(3,movedPlaybackIndex(2,4,0));assertEquals(2,movedPlaybackIndex(2,3,4))}
 @Test fun repeatAllWrapsOnlyNonemptyQueue(){assertEquals(-1,followingTrackIndex(0,0,true));assertEquals(0,followingTrackIndex(1,0,true));assertEquals(0,followingTrackIndex(3,2,true));assertEquals(-1,followingTrackIndex(3,2,false));assertEquals(1,followingTrackIndex(3,0,false))}
}
