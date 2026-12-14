package com.socialnet.mobile
import org.junit.Assert.assertEquals
import org.junit.Test

class TrackMixTest {
    private data class Song(val id:String, val artist:String, val genre:String)
    @Test fun seedAndCreditsWinOverFallback(){
        val seed=Song("seed","Alfa, Beta","Rock")
        val all=listOf(Song("other","Gamma","Jazz"),Song("genre","Delta","Rock"),seed,
            Song("match","Beta","Pop"),Song("hidden","Alfa","Rock"),Song("match","Beta","Pop"))
        val mix=trackMix(seed,all,setOf("hidden"),Song::id,Song::artist,Song::genre)
        assertEquals(listOf("seed","match","genre","other"),mix.map{it.id})
    }
    @Test fun noBlankOrRepeatedSeed(){
        assertEquals(listOf("a"),trackMix("a",listOf("a","","b"),setOf("b"),{it},{""},{""}))
    }
}
