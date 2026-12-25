// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

/** Against bytes from the official Meshtastic protobuf definitions. */
class WireTest {
    private val golden = Json.parseToJsonElement(File(repo, "app/testdata/meshtastic-wire.json").readText()).jsonObject
    private fun JsonObject.s(key: String) = getValue(key).jsonPrimitive.content
    private fun to(name: String) = golden.getValue("to_radio").jsonObject.getValue(name).jsonObject
    private fun from(name: String) = golden.getValue("from_radio").jsonObject.getValue(name).jsonObject
    private fun parse(name: String) = Wire.parse(unhex(from(name).s("hex")))

    @Test
    fun writesWhatMeshtasticWrites() {
        assertEquals(to("want_config").s("hex"), hex(Wire.wantConfig(to("want_config").s("nonce").toUInt())))
        for (name in listOf("hello", "full_frame")) {
            val v = to(name)
            assertEquals(v.s("hex"), hex(Wire.packet(v.s("to").toUInt(), v.s("id").toUInt(), unhex(v.s("payload")))))
        }
    }

    @Test
    fun readsWhatMeshtasticWrites() {
        assertEquals(FromRadio.MyNode(golden.s("node").toUInt()), parse("my_info"))
        assertEquals(FromRadio.ConfigComplete(69420u), parse("config_complete"))
        assertEquals(FromRadio.Notification, parse("notification"))
        assertEquals(FromRadio.Other, parse("queue_status"))
        for (name in listOf("reply", "mesh_packet")) {
            val packet = parse(name) as FromRadio.Packet
            assertEquals(from(name).s("from").toUInt(), packet.from)
            assertEquals(HOLDLINE_PORT, packet.port)
            assertArrayEquals(unhex(from(name).s("payload")), packet.payload)
        }
    }

    @Test
    fun survivesDamagedMessages() {
        val whole = unhex(from("reply").s("hex"))
        for (n in 1 until whole.size) Wire.parse(whole.copyOf(n)) // null or a shorter message, never a crash
        assertNull(Wire.parse(unhex("12ffffffff0f")))
        assertNull(Wire.parse(unhex("ffffffffffffffffffffffff")))
    }
}
