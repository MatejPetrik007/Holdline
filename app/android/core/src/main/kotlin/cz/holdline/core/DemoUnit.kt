// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.ReceiveChannel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.time.Instant
import kotlin.random.Random
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

/**
 * A pretend unit inside the app, to look around without hardware. It answers the same messages as a real one, but it has
 * no radio, verifies nothing and its alert is made up. The app marks everything from it as a demo.
 */
class DemoUnit(
    private val scope: CoroutineScope,
    private val pace: Duration = 4.milliseconds,
    private val state: State = State(),
    /** Its clock. Tests let time pass faster. */
    private val now: () -> Instant = Instant::now,
) : UnitPort {
    /** What a real unit keeps in flash, so that it survives the restart after an update. */
    class State(var language: String = "cs", var version: Version = Version(1, 0, 0)) {
        internal var askedAt = 0L
        internal var confirmedAt = 0L
    }

    private val out = Channel<ByteArray>(Channel.UNLIMITED)
    override val incoming: ReceiveChannel<ByteArray> get() = out
    private var download = ByteArray(0)
    private var received = 0
    private var next: Version? = null

    override fun poll() = Unit

    override suspend fun send(toRadio: ByteArray) {
        delay(pace)
        // ToRadio.want_config_id is field 3; everything else the app sends is a packet, field 1.
        if (toRadio[0].toInt() == 0x18) {
            out.trySend(byteArrayOf(0x1a, 6, 0x08) + varint(NODE))
            out.trySend(byteArrayOf(0x38) + toRadio.copyOfRange(1, toRadio.size))
            return
        }
        // A ToRadio packet and a FromRadio packet differ in the outer field number: 1 and 2.
        val packet = Wire.parse(byteArrayOf(0x12) + toRadio.copyOfRange(1, toRadio.size)) as? FromRadio.Packet ?: return
        val request = LocalLink.parseRequest(packet.payload) ?: return
        val answer = Wire.packet(NODE, 1u, answer(request))
        // The same packet as a FromRadio message from the unit: insert `from` in front of `to`.
        val body = byteArrayOf(0x0d) + NODE.le() + answer.dropOuter()
        out.trySend(byteArrayOf(0x12) + varint(body.size.toUInt()) + body)
        if (request.op == Op.UPDATE_END) scope.launch {
            delay(600.milliseconds)
            next?.let { state.version = it }
            out.close()
        }
    }

    /** The make-believe crisis centre needs a few seconds for everything. */
    private fun arrived(sentAt: Long) = sentAt != 0L && now().epochSecond - sentAt >= 8

    private fun answer(r: LocalLink.Request): ByteArray = when (r.op) {
        Op.HELLO -> {
            val v = state.version.pack().le()
            LocalLink.reply(r, Status.OK, data = byteArrayOf(0x17) + 0xde300001u.le() + v + state.language.toByteArray() + NODE.le() + v + BOARD.toByteArray())
        }
        Op.ALERT -> {
            val now = now().epochSecond
            val text = TEXT.getValue(state.language).toByteArray()
            val flags = (if (state.confirmedAt != 0L) 4 else 0) or (if (arrived(state.confirmedAt)) 8 else 0)
            download = 7u.le() + byteArrayOf(2, flags.toByte()) + (now - 1500).toUInt().le() + (now + 6 * 3600).toUInt().le() + state.language.toByteArray() + text
            LocalLink.reply(r, Status.OK, total = (download.size + READ - 1) / READ)
        }
        Op.READ ->
            if (r.seq * READ >= download.size) LocalLink.reply(r, Status.MALFORMED)
            else LocalLink.reply(r, Status.OK, data = download.copyOfRange(r.seq * READ, minOf((r.seq + 1) * READ, download.size)))
        Op.SET_LANG -> {
            val code = r.data.decodeToString()
            if (code in TEXT) { state.language = code; LocalLink.reply(r, Status.OK) } else LocalLink.reply(r, Status.MALFORMED)
        }
        Op.ASK -> {
            val now = now().epochSecond
            val wait = state.askedAt + 600 - now
            if (wait > 0) LocalLink.reply(r, Status.RATE_LIMITED, data = wait.toUInt().le())
            else { state.askedAt = now; LocalLink.reply(r, Status.OK, data = 0u.le()) }
        }
        Op.CONFIRM -> { if (state.confirmedAt == 0L) state.confirmedAt = now().epochSecond; LocalLink.reply(r, Status.OK) }
        Op.REPORT -> LocalLink.reply(r, Status.OK, data = byteArrayOf(3) + (5u * 3600u).le() + (19u * 3600u).le())
        Op.QUESTIONS -> {
            val progress = when {
                arrived(state.askedAt) -> QuestionState.ARRIVED
                now().epochSecond - state.askedAt >= 3 -> QuestionState.SENT
                else -> QuestionState.WAITING
            }
            LocalLink.reply(r, Status.OK, data = if (state.askedAt == 0L) ByteArray(0) else 1u.le() + progress.code.toByte())
        }
        Op.UPDATE_BEGIN -> { received = 0; LocalLink.reply(r, Status.OK) }
        Op.UPDATE_DATA -> { received += r.data.size; LocalLink.reply(r, Status.OK) }
        Op.UPDATE_END ->
            if (received != IMAGE_SIZE) LocalLink.reply(r, Status.BAD_SIGNATURE)
            else { next = NEW_VERSION; LocalLink.reply(r, Status.OK) }
        Op.WRITE -> LocalLink.reply(r, Status.OK)
        null -> LocalLink.reply(r, Status.UNSUPPORTED)
    }

    companion object {
        private val NODE = 0x51a7de30u
        private const val BOARD = "heltec-wireless-paper"
        private const val READ = 226
        private const val IMAGE_SIZE = 260_000
        private val NEW_VERSION = Version(1, 1, 0)
        private val TEXT = mapOf(
            "cs" to "Ukázka: Voda z vodovodu není pitná. Používejte balenou vodu, cisterna stojí na náměstí.",
            "pl" to "Przykład: Woda z kranu nie nadaje się do picia. Używaj wody butelkowanej, cysterna stoi na rynku.",
            "en" to "Example: Tap water is not safe to drink. Use bottled water; a water tanker is on the main square.",
        )

        /** The update a demo unit offers. */
        fun firmware(): Firmware {
            val image = Random(1).nextBytes(IMAGE_SIZE)
            return Firmware.demo(Release(BOARD, NEW_VERSION, NEW_VERSION.toString(), image.size, Firmware.sha512(image)), image)
        }

        private fun varint(value: UInt): ByteArray {
            var v = value
            var b = ByteArray(0)
            while (v >= 0x80u) { b += ((v and 0x7fu) or 0x80u).toByte(); v = v shr 7 }
            return b + v.toByte()
        }

        /** Strips the outer tag and length of a message with one field. */
        private fun ByteArray.dropOuter(): ByteArray {
            var at = 1
            while (this[at++].toInt() and 0x80 != 0) Unit
            return copyOfRange(at, size)
        }

        private fun Version.pack() = (major.toUInt() shl 22) or (minor.toUInt() shl 12) or (patch.toUInt() shl 1) or (if (preRelease) 0u else 1u)
    }
}
