// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import java.io.ByteArrayOutputStream

/** The Meshtastic port number that Holdline uses (firmware/household/core/hl_base.h, kPortNum). */
const val HOLDLINE_PORT = 300

/** What the app cares about in a FromRadio message. */
sealed interface FromRadio {
    data class MyNode(val node: UInt) : FromRadio
    data class ConfigComplete(val nonce: UInt) : FromRadio
    class Packet(val from: UInt, val port: Int, val payload: ByteArray) : FromRadio
    /** The unit has something new to say, for example an alert. Its text is not used: any part of Meshtastic may send one. */
    data object Notification : FromRadio
    data object Other : FromRadio
}

/**
 * The few Meshtastic protobuf messages the app needs, by hand: ToRadio, FromRadio, MeshPacket, Data.
 * Checked against the official definitions in app/testdata/meshtastic-wire.json.
 */
object Wire {
    fun wantConfig(nonce: UInt): ByteArray = Writer().varint(3, nonce.toULong()).bytes()

    /** A packet for the unit itself. A unit drops a packet whose id it has just seen, so every packet needs its own. */
    fun packet(to: UInt, id: UInt, payload: ByteArray): ByteArray {
        val data = Writer().varint(1, HOLDLINE_PORT.toULong()).bytes(2, payload).bytes()
        val packet = Writer().fixed32(2, to).bytes(4, data).fixed32(6, id).bytes()
        return Writer().bytes(1, packet).bytes()
    }

    /** Null when the bytes are not a well-formed message. */
    fun parse(message: ByteArray): FromRadio? = try {
        var out: FromRadio = FromRadio.Other
        Reader(message).forEachField { field, value ->
            when (field) {
                2 -> out = packetOf(value.bytes())
                3 -> out = FromRadio.MyNode(value.bytes().firstVarint(1))
                7 -> out = FromRadio.ConfigComplete(value.number().toUInt())
                16 -> out = FromRadio.Notification
            }
        }
        out
    } catch (_: IndexOutOfBoundsException) {
        null
    } catch (_: IllegalArgumentException) {
        null
    }

    private fun packetOf(message: ByteArray): FromRadio {
        var from = 0u
        var port = 0
        var payload = ByteArray(0)
        Reader(message).forEachField { field, value ->
            when (field) {
                1 -> from = value.number().toUInt()
                4 -> Reader(value.bytes()).forEachField { f, v ->
                    when (f) {
                        1 -> port = v.number().toInt()
                        2 -> payload = v.bytes()
                    }
                }
            }
        }
        return FromRadio.Packet(from, port, payload)
    }

    private fun ByteArray.firstVarint(field: Int): UInt {
        var out = 0u
        Reader(this).forEachField { f, v -> if (f == field) out = v.number().toUInt() }
        return out
    }

    private class Writer {
        private val out = ByteArrayOutputStream()
        private fun raw(value: ULong) {
            var v = value
            while (v >= 0x80uL) {
                out.write(((v and 0x7fuL) or 0x80uL).toInt())
                v = v shr 7
            }
            out.write(v.toInt())
        }
        fun varint(field: Int, value: ULong) = apply { raw((field.toULong() shl 3)); raw(value) }
        fun fixed32(field: Int, value: UInt) = apply { raw((field.toULong() shl 3) or 5uL); out.write(value.le()) }
        fun bytes(field: Int, value: ByteArray) = apply { raw((field.toULong() shl 3) or 2uL); raw(value.size.toULong()); out.write(value) }
        fun bytes(): ByteArray = out.toByteArray()
    }

    private class Value(private val number: ULong, private val bytes: ByteArray?) {
        fun number(): ULong { require(bytes == null); return number }
        fun bytes(): ByteArray = requireNotNull(bytes)
    }

    private class Reader(private val b: ByteArray) {
        private var at = 0
        private fun varint(): ULong {
            var v = 0uL
            for (shift in 0..63 step 7) {
                val x = b[at++].toULong()
                v = v or ((x and 0x7fuL) shl shift)
                if (x and 0x80uL == 0uL) return v
            }
            throw IllegalArgumentException("varint")
        }
        private fun take(n: Int): ByteArray {
            require(n >= 0 && n <= b.size - at)
            return b.copyOfRange(at, at + n).also { at += n }
        }
        fun forEachField(block: (Int, Value) -> Unit) {
            while (at < b.size) {
                val key = varint()
                val value = when ((key and 7uL).toInt()) {
                    0 -> Value(varint(), null)
                    1 -> Value(0uL, null).also { take(8) }
                    2 -> {
                        val n = varint()
                        require(n <= Int.MAX_VALUE.toULong())
                        Value(0uL, take(n.toInt()))
                    }
                    5 -> Value(take(4).u32(0).toULong(), null)
                    else -> throw IllegalArgumentException("wire type")
                }
                block((key shr 3).toInt(), value)
            }
        }
    }
}

internal fun UInt.le(): ByteArray = ByteArray(4) { (this shr (8 * it)).toByte() }
internal fun ByteArray.u16(at: Int): Int = (this[at].toInt() and 0xff) or ((this[at + 1].toInt() and 0xff) shl 8)
internal fun ByteArray.u32(at: Int): UInt = u16(at).toUInt() or (u16(at + 2).toUInt() shl 16)
