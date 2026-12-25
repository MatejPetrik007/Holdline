// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.coroutines.channels.Channel
import org.junit.Assume.assumeTrue
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File

val repo: File = generateSequence(File("").absoluteFile) { it.parentFile }.first { File(it, "firmware/protocol/holdline.proto").exists() }

fun hex(b: ByteArray) = b.toHex()
fun unhex(s: String) = requireNotNull(s.hexOrNull())

/** vectors.txt: `key = value` lines, strings in hex. */
val vectors: Map<String, String> by lazy {
    File(repo, "firmware/protocol/test-vectors/vectors.txt").readLines().filter { " = " in it }.associate { it.substringBefore(" = ") to it.substringAfter(" = ") }
}

/**
 * The unit's real code on the other end: firmware/household/core/test/hl_unit_sim.cpp, with this class in the place of
 * Meshtastic and Bluetooth. HL_UNIT_SIM names the program; without it these tests are skipped, except in CI.
 */
class SimUnit : UnitPort, AutoCloseable {
    private val program = System.getenv("HL_UNIT_SIM")
    private val process: Process
    private val stdin: BufferedWriter
    private val stdout: BufferedReader
    override val incoming = Channel<ByteArray>(Channel.UNLIMITED)
    internal var dropAnswer: ((LocalLink.Request) -> Boolean)? = null

    init {
        check(program != null || System.getenv("CI") == null) { "HL_UNIT_SIM is not set" }
        assumeTrue("HL_UNIT_SIM is not set", program != null)
        process = ProcessBuilder(program, File(repo, "firmware/protocol/test-vectors/vectors.txt").path).redirectError(ProcessBuilder.Redirect.INHERIT).start()
        stdin = process.outputWriter()
        stdout = process.inputReader()
    }

    fun command(line: String): String {
        stdin.write(line + "\n")
        stdin.flush()
        val name = line.substringBefore(' ')
        while (true) {
            val answer = stdout.readLine() ?: error("the simulator has stopped")
            if (answer.startsWith("event ")) incoming.trySend(unhex("820100")) // a ClientNotification without content
            else if (answer.startsWith(name)) return answer.substringAfter(' ')
        }
    }

    override fun poll() = Unit

    override suspend fun send(toRadio: ByteArray) {
        if (toRadio[0].toInt() == 0x18) {
            incoming.trySend(unhex("1a06088180" + "9c8d05"))
            incoming.trySend(byteArrayOf(0x38) + toRadio.drop(1))
            return
        }
        val packet = Wire.parse(byteArrayOf(0x12) + toRadio.drop(1)) as FromRadio.Packet
        val answer = unhex(command("local " + hex(packet.payload)))
        if (dropAnswer?.invoke(LocalLink.parseRequest(packet.payload)!!) != true) incoming.trySend(fromRadio(NODE, answer))
    }

    override fun close() {
        process.destroy()
    }

    companion object {
        val NODE = 0x51a70001u

        fun fromRadio(from: UInt, payload: ByteArray): ByteArray {
            fun field(tag: Int, b: ByteArray): ByteArray {
                val n = b.size
                return byteArrayOf(tag.toByte()) + (if (n < 128) byteArrayOf(n.toByte()) else byteArrayOf((n and 127 or 128).toByte(), (n shr 7).toByte())) + b
            }
            val data = unhex("08ac02") + field(0x12, payload)
            return field(0x12, byteArrayOf(0x0d) + from.le() + byteArrayOf(0x15) + NODE.le() + field(0x22, data))
        }
    }
}
