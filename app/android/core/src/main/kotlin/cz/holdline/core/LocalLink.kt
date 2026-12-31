// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import java.time.Instant
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/**
 * The frames between a unit and its paired phone (firmware/protocol/README.md, "Local link").
 *
 *     request:  A1 | op      | seq u16 | total u16 | data (at most 227 B)
 *     reply:    A1 | op|0x80 | status  | seq u16   | total u16 | data (at most 226 B)
 */
object LocalLink {
    private const val MAGIC = 0xa1
    const val MAX_DATA = 227
    private const val HEADER = 6
    private const val REPLY_HEADER = 7

    fun request(op: Op, seq: Int = 0, total: Int = 0, data: ByteArray = ByteArray(0)): ByteArray {
        require(data.size <= MAX_DATA)
        val head = byteArrayOf(MAGIC.toByte(), op.code.toByte(), seq.toByte(), (seq shr 8).toByte(), total.toByte(), (total shr 8).toByte())
        return head + data
    }

    fun parseReply(b: ByteArray): Reply? {
        if (b.size < REPLY_HEADER || b[0] != MAGIC.toByte()) return null
        val code = b[1].toInt() and 0xff
        if (code and 0x80 == 0) return null
        return Reply(code and 0x7f, Status.of(b[2].toInt() and 0xff), b.u16(3), b.u16(5), b.copyOfRange(REPLY_HEADER, b.size))
    }

    /** For [DemoUnit]: the unit's side of the link. */
    internal class Request(val op: Op?, val code: Int, val seq: Int, val total: Int, val data: ByteArray)

    internal fun parseRequest(b: ByteArray): Request? {
        if (b.size < HEADER || b[0] != MAGIC.toByte()) return null
        val code = b[1].toInt() and 0xff
        return Request(Op.entries.find { it.code == code }, code, b.u16(2), b.u16(4), b.copyOfRange(HEADER, b.size))
    }

    internal fun reply(to: Request, status: Status, total: Int = 0, data: ByteArray = ByteArray(0)): ByteArray =
        byteArrayOf(
            MAGIC.toByte(), (to.code or 0x80).toByte(), status.ordinal.toByte(),
            to.seq.toByte(), (to.seq shr 8).toByte(), total.toByte(), (total shr 8).toByte(),
        ) + data
}

enum class Op(val code: Int) {
    HELLO(0x01), READ(0x03), WRITE(0x04), SET_LANG(0x07), ASK(0x09), ALERT(0x0b), CONFIRM(0x0c), REPORT(0x0d), QUESTIONS(0x0e),
    UPDATE_BEGIN(0x10), UPDATE_DATA(0x11), UPDATE_END(0x12),
}

/** hl::Result in firmware/household/core/hl_base.h, in the same order. */
enum class Status {
    OK, DUPLICATE, INCOMPLETE, MALFORMED, UNSUPPORTED, TOO_LARGE, UNKNOWN_KEY, BAD_SIGNATURE, KEY_NOT_VALID, EXPIRED,
    OUT_OF_SCOPE, ROLLBACK, NOT_AUTHORIZED, BAD_TAG, RATE_LIMITED, NOT_PROVISIONED, STORAGE, INTERNAL;

    companion object {
        fun of(code: Int): Status = entries.getOrElse(code) { INTERNAL }
    }
}

class Reply(val op: Int, val status: Status, val seq: Int, val total: Int, val data: ByteArray)

/** What a unit says about itself. */
data class UnitInfo(
    val activated: Boolean,
    val router: Boolean,
    /** Knows [Op.CONFIRM], [Op.REPORT] and [Op.QUESTIONS]. Firmware before 0.0.4 does not. */
    val reports: Boolean,
    /** The unit trusts the published test keys: anybody can sign an alert for it. */
    val testKeys: Boolean,
    val unitId: UInt,
    val version: Version,
    val language: String,
    /** The highest version ever installed. The unit refuses this one and everything below. */
    val versionFloor: Version,
    val board: String,
) {
    companion object {
        fun parse(d: ByteArray): UnitInfo? {
            if (d.size < 19) return null
            val flags = d[0].toInt()
            return UnitInfo(
                activated = flags and 1 != 0,
                router = flags and 8 != 0,
                reports = flags and 16 != 0,
                testKeys = flags and 0x80 != 0,
                unitId = d.u32(1),
                version = Version.unpack(d.u32(5)),
                language = String(d, 9, 2, Charsets.US_ASCII),
                versionFloor = Version.unpack(d.u32(15)),
                board = String(d, 19, d.size - 19, Charsets.US_ASCII),
            )
        }
    }
}

enum class Severity { INFO, WARNING, DANGER }

/** The alert on the unit's screen. The unit has verified its signature; the app cannot and does not. */
data class UnitAlert(
    val id: UInt,
    val severity: Severity,
    val expired: Boolean,
    /** No translation into the unit's language was sent, so this is the original text. */
    val original: Boolean,
    /** Somebody has confirmed that he has read it, here or on the unit. */
    val confirmed: Boolean,
    /** The crisis centre knows about the confirmation. */
    val known: Boolean,
    val issuedAt: Instant,
    val expiresAt: Instant,
    val language: String,
    val text: String,
) {
    companion object {
        fun parse(d: ByteArray): UnitAlert? {
            if (d.size < 16) return null
            return UnitAlert(
                id = d.u32(0),
                // An unknown level is shown as the highest one, never as less than it is.
                severity = when (d[4].toInt()) { 1 -> Severity.INFO; 2 -> Severity.WARNING; else -> Severity.DANGER },
                expired = d[5].toInt() and 1 != 0,
                original = d[5].toInt() and 2 != 0,
                confirmed = d[5].toInt() and 4 != 0,
                known = d[5].toInt() and 8 != 0,
                issuedAt = Instant.ofEpochSecond(d.u32(6).toLong()),
                expiresAt = Instant.ofEpochSecond(d.u32(10).toLong()),
                language = String(d, 14, 2, Charsets.US_ASCII),
                text = String(d, 16, d.size - 16, Charsets.UTF_8),
            )
        }
    }
}

/** What the unit reports to the crisis centre about itself: only when. Times are from now. */
data class UnitReport(
    /** The crisis centre can switch the reports off. */
    val on: Boolean,
    /** The crisis centre has confirmed the last one. */
    val received: Boolean,
    /** Null when the unit has sent none since its start. */
    val sentAgo: Duration?,
    val next: Duration?,
) {
    companion object {
        fun parse(d: ByteArray): UnitReport? {
            if (d.size < 9) return null
            val flags = d[0].toInt()
            fun time(at: Int) = d.u32(at).takeIf { it != UInt.MAX_VALUE }?.toLong()?.seconds
            return UnitReport(on = flags and 1 != 0, received = flags and 2 != 0, sentAgo = time(1), next = time(5))
        }
    }
}

/** The unit's numbers for them, in the order of what happens to a question. */
enum class QuestionState(val code: Int) { WAITING(1), SENT(2), ARRIVED(4), ANSWERED(3) }

/** A question the unit has taken over. Its text stays with whoever has written it. */
data class UnitQuestion(val id: UInt, val state: QuestionState) {
    companion object {
        /** The newest first. A state that this app does not know counts as sent. */
        fun parse(d: ByteArray): List<UnitQuestion> = List(d.size / 5) { i ->
            UnitQuestion(d.u32(5 * i), QuestionState.entries.find { it.code == d[5 * i + 4].toInt() } ?: QuestionState.SENT)
        }
    }
}
