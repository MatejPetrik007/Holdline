// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import org.bouncycastle.crypto.generators.MLDSAKeyPairGenerator
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters
import org.bouncycastle.crypto.params.MLDSAKeyGenerationParameters
import org.bouncycastle.crypto.params.MLDSAParameters
import org.bouncycastle.crypto.params.MLDSAPrivateKeyParameters
import org.bouncycastle.crypto.params.MLDSAPublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import org.bouncycastle.crypto.signers.MLDSASigner
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.security.SecureRandom
import java.time.Instant
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlin.random.Random
import kotlin.time.Duration

class UnitClientTest {
    private fun withSim(block: suspend CoroutineScope.(SimUnit, UnitClient) -> Unit) = runBlocking {
        SimUnit().use { sim ->
            val scope = CoroutineScope(Dispatchers.Default)
            try {
                withTimeout(120_000) { block(sim, UnitClient(sim, scope)) }
            } finally {
                scope.cancel()
            }
        }
    }

    /** A publisher with keys of its own, in the place of tools/sign.mjs. */
    private class Publisher {
        private val ed = Ed25519PrivateKeyParameters(SecureRandom())
        private val pq = MLDSAKeyPairGenerator().apply { init(MLDSAKeyGenerationParameters(SecureRandom(), MLDSAParameters.ml_dsa_65)) }.generateKeyPair()
        val keys = PublisherKeys(ed.generatePublicKey().encoded, (pq.public as MLDSAPublicKeyParameters).encoded)

        fun release(version: String, board: String, image: ByteArray): Firmware {
            val manifest = """{"name":"holdline","version":"$version","board":"$board","files":[{"name":"firmware.bin","size":${image.size},"sha256":"${Firmware.sha256(image)}"}]}""".toByteArray()
            val a = Ed25519Signer().apply { init(true, ed); update(manifest, 0, manifest.size) }.generateSignature()
            val b = MLDSASigner().apply { init(true, pq.private as MLDSAPrivateKeyParameters); update(manifest, 0, manifest.size) }.generateSignature()
            return Firmware.verify(manifest, """{"ML-DSA-65":"${hex(b)}","Ed25519":"${hex(a)}"}""".toByteArray(), image, keys)
        }
    }

    private suspend fun refused(status: Status, block: suspend () -> Unit) {
        try {
            block()
        } catch (e: UnitException.Refused) {
            assertEquals(status, e.status)
            return
        }
        fail("expected $status")
    }

    @Test
    fun activatedUnit() = withSim { sim, client ->
        assertEquals("ok", sim.command("provision"))
        val info = client.open()
        assertTrue(info.activated && info.testKeys && !info.router)
        assertEquals("host-sim", info.board)
        assertNull(client.alert())

        // An alert in three languages arrives by radio.
        val news = launch(start = kotlinx.coroutines.CoroutineStart.UNDISPATCHED) { client.news.first() }
        for (i in 0 until vectors.getValue("alerts.all_langs.packets.#").toInt()) sim.command("radio " + vectors["alerts.all_langs.packets.$i"])
        news.join()
        client.setLanguage("pl")
        val alert = client.alert()!!
        assertEquals(Severity.DANGER, alert.severity)
        assertEquals(vectors["alerts.all_langs.fields.issued_at"], alert.issuedAt.epochSecond.toString())
        assertEquals("pl", alert.language)
        val shown = sim.command("show").split(" ")
        assertEquals(shown.last(), hex(alert.text.toByteArray()))
        client.setLanguage("cs")
        assertEquals("cs", client.info().language)
        assertTrue(client.alert()!!.text != alert.text)
        refused(Status.MALFORMED) { client.setLanguage("C1") }

        // A question goes out once; the next one has to wait.
        assertEquals(AskResult.Accepted, client.ask(2, "Kde je cisterna s vodou?"))
        assertEquals("1:waiting", sim.command("questions"))
        val wait = client.ask(0, "A ještě?") as AskResult.Wait
        assertTrue(wait.seconds in 1..600)
        assertEquals(AskResult.Accepted, sim.command("advance 601").let { client.ask(0, "ř".repeat(100)) })
    }

    /**
     * What a crisis centre broadcasts when a message of the simulated unit has reached it (firmware/protocol/README.md,
     * section 9). [type]: 3 for a question, 7 for a report.
     */
    private fun receipt(type: Int, id: UInt): String {
        val named = "HLv1-rcpt".toByteArray() + type.toByte() + vectors.getValue("unit.unit_id").toUInt().le() + id.le()
        val code = Mac.getInstance("HmacSHA256").run { init(SecretKeySpec(unhex(vectors.getValue("unit.key")), algorithm)); doFinal(named) }
        return hex(byteArrayOf(1, 8) + (id + 1000u).le() + byteArrayOf(0, 1) + ByteArray(6) + code.copyOf(4))
    }

    @Test
    fun whatTheCrisisCentreGetsToKnow() = withSim { sim, client ->
        sim.command("provision")
        assertTrue(client.open().reports)
        var report = client.report()
        assertEquals(listOf(true, false, null), listOf(report.on, report.received, report.sentAgo))
        assertTrue(report.next!!.inWholeSeconds in 1..600)

        sim.command("radio " + vectors["alerts.with_window.packets.0"])
        val alert = client.alert()!!
        assertTrue(!alert.confirmed && !alert.known)
        client.confirm(alert)
        assertEquals(alert.copy(confirmed = true), client.alert())
        assertNull("whoever listens must not learn that somebody is at home", client.report().sentAgo)
        // Its next report carries the confirmation.
        val packet = unhex(sim.command("report").split(" ")[2])
        assertEquals("ok", sim.command("radio " + receipt(7, packet.u32(2))))
        assertEquals(alert.copy(confirmed = true, known = true), client.alert())
        report = client.report()
        assertEquals(true to Duration.ZERO, report.received to report.sentAgo)

        assertTrue(client.questions().isEmpty())
        client.ask(2, "Kde je cisterna s vodou?")
        assertEquals(QuestionState.WAITING, client.questions().single().state)
        sim.command("tx")
        assertEquals(QuestionState.SENT, client.questions().single().state)
        sim.command("radio " + receipt(3, client.questions().single().id))
        assertEquals(QuestionState.ARRIVED, client.questions().single().state)

        // The alert is over: there is nothing left to confirm.
        sim.command("advance ${7 * 86400}")
        try {
            client.confirm(alert)
            fail("expected a refusal")
        } catch (_: UnitException.Refused) {
        }
    }

    @Test
    fun unitThatIsNotActivated() = withSim { _, client ->
        assertTrue(!client.open().activated)
        refused(Status.NOT_PROVISIONED) { client.ask(0, "Haló?") }
    }

    @Test
    fun signedUpdate() = withSim { sim, client ->
        val publisher = Publisher()
        sim.command("publisher ${hex(publisher.keys.ed25519)} ${hex(publisher.keys.mldsa65)} test-board 1.0.0")
        val info = client.open()
        assertEquals("test-board", info.board)
        assertEquals(Version(1, 0, 0), info.versionFloor)

        // About the size of the real image, and not a multiple of the piece size.
        val image = Random(5).nextBytes(1_457_905)
        val next = publisher.release("1.1.0", "test-board", image)
        assertTrue(next.release.installableOn(info))
        val seen = mutableListOf<Int>()
        client.update(next) { sent, total -> assertEquals(image.size, total); seen += sent }
        assertEquals("1.1.0 ${image.size} ${Firmware.sha256(image)}", sim.command("image"))
        assertEquals(seen.sorted(), seen)
        assertEquals(image.size, seen.last())
        assertEquals(Version(1, 1, 0), client.info().version)

        refused(Status.ROLLBACK) { client.update(publisher.release("1.0.5", "test-board", image)) { _, _ -> } }
        refused(Status.UNSUPPORTED) { client.update(publisher.release("2.0.0", "other-board", image)) { _, _ -> } }
        refused(Status.BAD_SIGNATURE) { client.update(Publisher().release("2.0.0", "test-board", image)) { _, _ -> } }
        assertTrue(sim.command("image").startsWith("1.1.0"))
    }

    @Test
    fun lostAnswerEndsTheUpdateAndASecondTryWorks() = withSim { sim, client ->
        val publisher = Publisher()
        sim.command("publisher ${hex(publisher.keys.ed25519)} ${hex(publisher.keys.mldsa65)} test-board 1.0.0")
        client.open()
        val firmware = publisher.release("1.1.0", "test-board", Random(6).nextBytes(100_000))
        sim.dropAnswer = { it.op == Op.UPDATE_DATA && it.seq == 100 }
        try {
            client.update(firmware) { _, _ -> }
            fail("expected no answer")
        } catch (_: UnitException.NoAnswer) {
        }
        assertEquals("none", sim.command("image"))
        sim.dropAnswer = null
        client.update(firmware) { _, _ -> }
        assertTrue(sim.command("image").startsWith("1.1.0"))
    }

    @Test
    fun unverifiedRadioTrafficIsNotAnAnswer() = withSim { sim, client ->
        client.open()
        // Somebody broadcasts a frame that looks like an answer to ALERT.
        sim.incoming.trySend(SimUnit.fromRadio(0x99u, unhex("a18b0000000100")))
        yield()
        assertNull(client.alert())
    }

    @Test
    fun demo() = runBlocking {
        val scope = CoroutineScope(Dispatchers.Default)
        try {
            val state = DemoUnit.State()
            var now = Instant.now()
            val client = UnitClient(DemoUnit(scope, Duration.ZERO, state) { now }, scope)
            val info = client.open()
            assertEquals("cs" to true, info.language to info.reports)
            client.setLanguage("en")
            val alert = client.alert()!!
            assertEquals("en", alert.language)
            client.confirm(alert)
            assertEquals(alert.copy(confirmed = true), client.alert())
            assertTrue(client.questions().isEmpty())
            assertEquals(AskResult.Accepted, client.ask(0, "?"))
            assertTrue(client.ask(0, "?") is AskResult.Wait)
            assertEquals(QuestionState.WAITING, client.questions().single().state)
            now = now.plusSeconds(10)
            assertEquals(QuestionState.ARRIVED, client.questions().single().state)
            assertTrue(client.alert()!!.known)
            assertTrue(client.report().received)
            val firmware = DemoUnit.firmware()
            assertTrue(firmware.release.installableOn(info))
            client.update(firmware) { _, _ -> }
            withTimeout(5000) { while (true) try { client.info(); kotlinx.coroutines.delay(50) } catch (_: UnitException.Disconnected) { break } }
            assertEquals(firmware.release.version, UnitClient(DemoUnit(scope, Duration.ZERO, state), scope).open().version)
        } finally {
            scope.cancel()
        }
    }
}
