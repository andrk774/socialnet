package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.time.LocalDate

class SectionParityTest {
    private val server="https://social.example/"
    private val guid="dc14a756-7ec7-42bd-bdb3-1b61cd2e56ad"

    @Test fun navigateWithAllSupportedArguments() {
        listOf("admin","admin/users","admin/errors","admin?tab=users&user=42","admin?tab=tickets&ticket=81",
            "scheduled?community=42","ads","articles/new","articles/4","articles/4/edit","fundraisers/3",
            "events/3","events/3/print","events/3?from=qr","hikes/new","routes/$guid/team","trails/$guid",
            "search/geo?lon=-180&lat=90","offline/routes","digital?library=1","digital?author=43",
            "coins","wallet?payment=$guid","loyalty?tab=promo","market?product=3","market?tab=exchange",
            "forms?submission=$guid","forms?article=SN-123","forms?community=1","forms?ad=2","workflows?community=2",
            "booking","spoken","profile-preview","edit?section=education","support?ticket=3","reports/mine",
            "collections/87","help/comments","studio/insights","statistics","games","dating",arcadeRoot
        ).forEach { assertEquals(it,it,nativeSection(server,server+it)) }
    }

    @Test fun rejectedFiltersStayIntactForTheWebClient() {
        listOf("im/23?unread=1","admin?tab=tickets&ticket=0","admin?tab=users&ticket=7","ads?campaign=1",
            "forms?community=-1","events/2/print?from=qr","scheduled?community=1&community=2",
            "search/geo?lat=90.1&lon=1","search/geo?lat=NaN&lon=0","edit?section=other","wallet?payment=x&amount=1",
            "collections/1.0","digital?author=0","articles/0/edit","routes/fake/team","market?product=1#details"
        ).forEach { assertNull(it,nativeSection(server,server+it)) }
    }

    @Test fun outsideIntentsCannotApproveOrBecomePrivilegedLinks() {
        assertEquals("u/anna",socialLink(server,server+"u/anna"))
        assertEquals("digital?author=8",socialLink(server,server+"digital?author=8"))
        listOf("https://evil.example/p/42",server+"oauth/authorize",server+"qr-login",server+"admin",server+"away",
            "https://user@social.example/articles/3","http://social.example/market",server+"market?next=42").forEach {
            assertNull(it,socialLink(server,it))
        }
    }

    @Test fun localClientCoversTheSpaWithoutCapturingServerEndpoints() {
        val app=sequenceOf("../..","..",".").map {File(it,"web/ts/app/main.tsx")}.first {it.isFile}
        val routes=Regex("""match\("(/[^"]+)"""").findAll(app.readText()).map { it.groupValues[1] }.toSet()
        assertTrue(routes.size>70)
        val hosted=setOf("/qr-login","/oauth/authorize","/wallet")
        routes.forEach { assertEquals(it,if(it in hosted)null else "index.html",bundledEntry(it)) }
        listOf("/api/v1/posts","/login","/auth/refresh","/media/u","//posts","/static/app/api.js",
            "/collections/../admin","/static/games/snake/../index.html","/reset-password").forEach {assertNull(bundledEntry(it))}
        listOf("/static/translation-worker.js","/static/../index.html","/static/app/%2e%2e/api.js","/static/app//file.js","/static/api.json",
            "/static/app/a.js/../b.js","/static/app/a.ts").forEach {assertNull(sectionResource(it))}
        assertEquals("app/bundle.js",sectionResource("/static/app/bundle.js"))
        assertEquals(6,arcadeTitles.size)
        arcadeTitles.keys.forEach {
            assertEquals("games/$it/index.html",bundledEntry("/static/games/$it/index.html"))
            assertEquals("games/$it/game.mjs",sectionResource("/static/games/$it/game.mjs"))
        }
    }

    @Test fun birthRangesAndProfileRowsAreValidatedBeforeSaving() {
        val date=LocalDate.of(2027,1,1)
        assertTrue(adultBirth("2009-01-01",date))
        assertFalse(adultBirth("2009-01-02",date))
        assertFalse(adultBirth("2020-13-04",date))
        assertEquals(8,profileFields.size)
        val item=mapOf("name" to "Колледж","start_year" to "2024","end_year" to "2027")
        val section=ProfileDraft("education",2L,"only_me",listOf(item))
        assertTrue(section.valid(date))
        assertFalse(section.copy(rows=listOf(item+("end_year" to "2023"))).valid(date))
        assertFalse(section.copy(rows=List(31){item}).valid(date))
        assertFalse(section.copy(access="public").valid(date))
        assertFalse(section.copy(rows=listOf(mapOf("name" to " "))).valid(date))
        assertTrue(section.copy(rows=emptyList()).valid(date))
        assertFalse(ProfileDraft("contacts",0L,"friends",listOf(mapOf("website" to "javascript:void(0)"))).valid(date))
    }

    @Test fun exportIsSpreadsheetSafeAndPostLinksMustBelongToThisInstallation() {
        assertEquals("\"' =10+10\"",csvCell(" =10+10"))
        assertEquals("\"a\"\"b\"",csvCell("a\"b"))
        assertEquals("26",collectionTarget("post",BuildConfig.SERVER_URL+"p/26"))
        assertNull(collectionTarget("post","https://foreign.example/p/26"))
        assertNull(collectionTarget("link","intent://target"))
        assertNull(collectionTarget("post","-3"))
    }
}
