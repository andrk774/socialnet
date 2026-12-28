package com.socialnet.mobile

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.nio.file.Files

class AndroidPreferencesTest {
    @get:Rule val temp = TemporaryFolder()

    @Test fun tabsRestoreOrderAndRejectUnknownDuplicatesOrMissingCoreActions() {
        val custom = listOf("Меню", "Уведомления", "Главная", "Друзья", "Чаты")
        assertEquals(custom, parseTabs(custom.joinToString("|")))
        for (value in listOf("", "Чаты|Меню", "Главная|Чаты|Музыка|Поиск|Друзья",
            "Главная|Чаты|Музыка|Музыка|Меню", "Главная|Чаты|Друзья|https://invalid|Меню")) {
            assertEquals(defaultTabs, parseTabs(value))
        }
    }

    @Test fun unfoldingSwitchesToRailOnlyWhenThereIsSpaceForAllTabs() {
        assertFalse(railFits(599, 840))
        assertFalse(railFits(800, 380))
        assertTrue(railFits(600, 480))
    }

    @Test fun releaseNoticeExcludesNewInstallDowngradeAndAlreadySeenVersion() {
        assertFalse(showReleaseNotes(1L, 1L, 0, 30))
        assertTrue(showReleaseNotes(1L, 2L, 0, 30))
        assertFalse(showReleaseNotes(1L, 3L, 30, 30))
        assertFalse(showReleaseNotes(1L, 4L, 30, 29))
        assertTrue(showReleaseNotes(1L, 5L, 30, 31))
    }

    @Test fun automaticCleanupLeavesNewFilesOutboxAndInstallersAlone() {
        val root = temp.root
        val shared = temp.newFolder("shared")
        val effects = temp.newFolder("story-effects")
        val drafts = temp.newFolder("mobile-sync")
        val archive = temp.newFolder("app-updates")
        fun write(dir: File, name: String, modified: Long) = File(dir, name).apply {
            writeBytes(ByteArray(1024))
            assertTrue(setLastModified(modified))
        }
        val old = write(shared, "a", 100000)
        val fresh = write(effects, "a", 200000)
        val draft = write(drafts, "attachment", 100000)
        val update = write(archive, "install.apk", 100000)
        assertEquals(CacheStats(bytes = 2048L), sharedCache(root, null))
        assertTrue(old.exists())
        assertEquals(CacheStats(bytes = 1024L, removed = 1024L), sharedCache(root, 100000L))
        assertFalse(old.exists())
        assertTrue(fresh.exists())
        assertTrue(update.exists())
        assertTrue(draft.exists())
        assertEquals(CacheStats(removed = 1024L), sharedCache(root, 300000L))
        assertEquals(CacheStats(), sharedCache(root, null))
    }

    @Test fun automaticCleanupDoesNotFollowSymbolicLinks() {
        val shared = temp.newFolder("shared")
        val source = temp.newFolder("mobile-sync").resolve("attachment").apply { writeBytes(ByteArray(1024)) }
        val link = try { Files.createSymbolicLink(File(shared, "link").toPath(), source.toPath()) }
        catch (e: java.nio.file.FileSystemException) { org.junit.Assume.assumeNoException("OS does not allow test symlinks", e); return }
        catch (e: UnsupportedOperationException) { org.junit.Assume.assumeNoException(e); return }
        assertEquals(CacheStats(), sharedCache(temp.root, Long.MAX_VALUE))
        assertTrue(source.exists())
        assertTrue(Files.isSymbolicLink(link))
    }
}
