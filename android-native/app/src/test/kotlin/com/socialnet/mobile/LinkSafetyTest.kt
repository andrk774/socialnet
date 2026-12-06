package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test

class LinkSafetyTest {
 @Test fun sharedUrlCases(){
  val stream=javaClass.classLoader!!.getResourceAsStream("link-safety.tsv")!!
  var count=0
  stream.bufferedReader().useLines { lines->lines.filter{it.isNotBlank()&&!it.startsWith('#')}.forEach{line->
   val (url,blocked,warning)=line.split('\t');val result=checkExternalLink(url)
   assertEquals(url,blocked.toBoolean(),result.blocked)
   assertEquals(url,warning.toBoolean(),result.reasons.isNotEmpty());count++
  }}
  assertTrue(count>=25)
 }
 @Test fun invisibleCharactersAndLength(){
  for(char in listOf('\n','\t','\u202e','\u2066','\u200b'))assertTrue(checkExternalLink("https://example.com/${char}path").blocked)
  assertTrue(checkExternalLink("https://example.com/"+"x".repeat(8192)).blocked)
 }
}
