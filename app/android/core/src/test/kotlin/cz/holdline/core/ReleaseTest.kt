// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class ReleaseTest {
    private val site = File(repo, "site")
    private val keys = PublisherKeys.parse(File(site, "pubkey.json").readText())
    private val releases = Release.list(File(site, "releases.json").readText())
    private fun file(release: Release, name: String) = File(site, "${release.path}/$name").readBytes()
    private fun unit(floor: String, testKeys: Boolean = false, board: String = "heltec-wireless-paper") =
        Version.parse(floor)!!.let { UnitInfo(true, false, true, testKeys, 1u, it, "cs", it, board) }

    @Test
    fun acceptsEveryReleaseOnTheWebsiteThatHasASha512() {
        assertTrue(releases.size >= 4)
        for (r in releases) {
            val firmware = Firmware.verify(file(r, "manifest.json"), file(r, "manifest.sig"), file(r, "firmware.bin"), keys)
            assertEquals(r.sha512, firmware.release.sha512)
            assertEquals(r.version, firmware.release.version)
        }
    }

    @Test
    fun refusesAReleaseWithoutASha512() {
        fun old(name: String) = File(repo, "site/releases/ci-bdfc733/heltec-wireless-paper/$name").readBytes()
        assertTrue(releases.none { "ci-bdfc733" in it.path })
        val error = assertThrows(BadFirmware::class.java) { Firmware.verify(old("manifest.json"), old("manifest.sig"), old("firmware.bin"), keys) }
        assertTrue(error.message!!, "manifest" in error.message!!)
    }

    @Test
    fun refusesAnythingChanged() {
        val r = releases.first()
        val manifest = file(r, "manifest.json"); val sig = file(r, "manifest.sig"); val image = file(r, "firmware.bin")
        fun ByteArray.flipped(at: Int) = clone().also { it[at] = (it[at].toInt() xor 1).toByte() }
        assertThrows(BadFirmware::class.java) { Firmware.verify(manifest.flipped(40), sig, image, keys) }
        assertThrows(BadFirmware::class.java) { Firmware.verify(manifest, sig, image.flipped(1000), keys) }
        assertThrows(BadFirmware::class.java) { Firmware.verify(manifest, sig, image.copyOf(image.size - 1), keys) }
        assertThrows(BadFirmware::class.java) { Firmware.verify(manifest, "{}".toByteArray(), image, keys) }
        // One good signature is not enough, whichever it is. The first hex digit of each signature follows its name.
        for (alg in listOf("ML-DSA-65", "Ed25519")) {
            val text = sig.decodeToString()
            val at = text.indexOf("\"", text.indexOf("\"$alg\"") + alg.length + 2) + 9
            val changed = text.replaceRange(at, at + 1, if (text[at] == '0') "1" else "0").toByteArray()
            val error = assertThrows(BadFirmware::class.java) { Firmware.verify(manifest, changed, image, keys) }
            assertTrue(error.message!!, alg in error.message!!)
        }
    }

    @Test
    fun ordersVersionsLikeTheUnit() {
        val order = listOf("0.0.0-dev", "0.0.0", "0.0.1", "0.2.0", "0.10.0", "1.0.0-rc1", "1.0.0").map { Version.parse(it)!! }
        assertEquals(order, order.shuffled().sorted())
        assertNull(Version.parse("1.0"))
        assertNull(Version.parse("1.0.0-"))
        assertNull(Version.parse("1024.0.0"))
    }

    @Test
    fun offersOnlyWhatTheUnitWouldTake() {
        fun release(version: String, board: String = "heltec-wireless-paper") = Release(board, Version.parse(version)!!, version, 1, "", "releases/x")
        val all = listOf(release("1.0.0"), release("1.2.0"), release("1.3.0-rc1"), release("2.0.0", board = "diy-s3-eink"))
        assertEquals("1.2.0", Release.newestFor(unit("1.0.0"), all)?.versionText)
        assertEquals("1.3.0-rc1", Release.newestFor(unit("1.0.0", testKeys = true), all)?.versionText)
        assertNull(Release.newestFor(unit("1.2.0"), all)) // the same version again is refused by the unit
    }

    @Test
    fun ignoresBadEntries() {
        val good = File(site, "releases.json").readText().trim().removePrefix("[").removeSuffix("]")
        assertEquals(releases.size, Release.list("[{\"name\":\"holdline\"},3,$good]").size)
        assertTrue(Release.list("<html>").isEmpty())
        assertFalse(Release.list(File(site, "releases.json").readText().replace("\"releases/ci-", "\"../releases/ci-")).any { ".." in it.path.split("/") })
    }

    @Test
    fun appPinsThePublisherKeysOfTheWebsite() {
        assertEquals(File(site, "pubkey.json").readText(), File(repo, "app/android/app/src/main/assets/pubkey.json").readText())
    }
}
