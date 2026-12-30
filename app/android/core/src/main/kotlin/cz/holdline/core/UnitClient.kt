// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.ReceiveChannel
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.random.Random
import kotlin.random.nextUInt
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** A connection to a unit that carries whole ToRadio and FromRadio messages: Bluetooth, or [DemoUnit]. */
interface UnitPort {
    /** FromRadio messages in the order in which the unit sent them. Closed when the connection ends. */
    val incoming: ReceiveChannel<ByteArray>
    suspend fun send(toRadio: ByteArray)
    /** Look for waiting messages now, without a notification from the unit. */
    fun poll()
    /** Faster, at the cost of battery. For an update. */
    fun hurry() = Unit
}

sealed class UnitException(message: String) : Exception(message) {
    class Disconnected : UnitException("the connection to the unit ended")
    class NoAnswer(op: Op?) : UnitException("no answer to ${op ?: "the handshake"}")
    class Refused(val op: Op, val status: Status) : UnitException("$op: $status")
}

sealed interface AskResult {
    data object Accepted : AskResult
    data class Wait(val seconds: Long) : AskResult
}

/** Talks to one connected unit. One request at a time; safe to call from several coroutines. */
class UnitClient(private val port: UnitPort, scope: CoroutineScope) {
    private val replies = Channel<Reply>(Channel.UNLIMITED)
    private val configured = CompletableDeferred<Unit>()
    private val lock = Mutex()
    private var packetId = Random.nextUInt()

    @Volatile
    private var node = 0u

    private val _news = MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    /** The unit has something new: ask for the alert again. */
    val news: SharedFlow<Unit> = _news.asSharedFlow()

    private val pump = scope.launch { for (message in port.incoming) dispatch(message) }

    init {
        pump.invokeOnCompletion {
            replies.close(UnitException.Disconnected())
            configured.completeExceptionally(UnitException.Disconnected())
        }
    }

    /** Returns when the connection has ended. */
    suspend fun awaitEnd() = pump.join()

    private fun dispatch(message: ByteArray) {
        when (val m = Wire.parse(message)) {
            is FromRadio.MyNode -> node = m.node
            is FromRadio.ConfigComplete -> if (m.nonce == HANDSHAKE) configured.complete(Unit)
            FromRadio.Notification -> _news.tryEmit(Unit)
            // Only the unit's own answers. What it heard on the radio arrives here too and is not verified.
            is FromRadio.Packet -> if (m.port == HOLDLINE_PORT && m.from == node) LocalLink.parseReply(m.payload)?.let { replies.trySend(it) }
            else -> Unit
        }
    }

    /** The Meshtastic handshake. A unit hands out no packets before it. */
    suspend fun open(): UnitInfo {
        port.send(Wire.wantConfig(HANDSHAKE))
        port.poll()
        withTimeoutOrNull(30.seconds) {
            while (withTimeoutOrNull(POLL) { configured.await() } == null) port.poll()
        } ?: throw UnitException.NoAnswer(null)
        return info()
    }

    suspend fun info(): UnitInfo {
        val reply = call(Op.HELLO)
        return UnitInfo.parse(reply.data) ?: throw UnitException.Refused(Op.HELLO, Status.MALFORMED)
    }

    /** The alert on the unit's screen, or null when there is none. */
    suspend fun alert(): UnitAlert? = lock.withLock {
        val total = exchange(Op.ALERT).ok().total
        if (total == 0) return null
        var all = ByteArray(0)
        for (i in 0 until total) all += exchange(Op.READ, seq = i).ok().data
        UnitAlert.parse(all) ?: throw UnitException.Refused(Op.ALERT, Status.MALFORMED)
    }

    /** Somebody has read this alert. The unit tells the crisis centre with its next report. */
    suspend fun confirm(alert: UnitAlert) {
        call(Op.CONFIRM, alert.id.le())
    }

    suspend fun report(): UnitReport = UnitReport.parse(call(Op.REPORT).data) ?: throw UnitException.Refused(Op.REPORT, Status.MALFORMED)

    /** What has become of the questions the unit has taken over, the newest first. */
    suspend fun questions(): List<UnitQuestion> = UnitQuestion.parse(call(Op.QUESTIONS).data)

    suspend fun setLanguage(code: String) {
        call(Op.SET_LANG, code.toByteArray(Charsets.US_ASCII))
    }

    /** Hands a question to the unit, which encrypts it for the crisis centre and sends it by radio. */
    suspend fun ask(category: Int, text: String): AskResult = lock.withLock {
        val bytes = text.toByteArray()
        require(bytes.size in 1..MAX_QUESTION)
        val reply = exchange(Op.ASK, data = byteArrayOf(category.toByte()) + bytes)
        when {
            reply.status == Status.RATE_LIMITED && reply.data.size >= 4 -> AskResult.Wait(reply.data.u32(0).toLong())
            else -> { reply.ok(); AskResult.Accepted }
        }
    }

    /**
     * Sends a signed release. The unit checks both signatures before the first byte and the hash after the last;
     * until then it keeps running what it runs. Afterwards it restarts and the connection ends.
     *
     * UPDATE_DATA carries no offset, so after a lost answer nobody knows whether the piece was written: this fails
     * and the caller starts from the beginning.
     */
    suspend fun update(firmware: Firmware, onProgress: (sent: Int, total: Int) -> Unit) = lock.withLock {
        port.hurry()
        val head = firmware.manifest + firmware.signature
        val parts = pieces(head.size)
        for (i in 0 until parts) exchange(Op.WRITE, i, parts, head.piece(i)).ok()
        // The unit verifies a post-quantum signature and erases the flash before it answers.
        exchange(Op.UPDATE_BEGIN, data = firmware.manifest.size.toUInt().le(), timeout = 90.seconds).ok()

        val image = firmware.image
        val total = pieces(image.size)
        var sent = 0
        var done = 0
        onProgress(0, image.size)
        while (done < total) {
            while (sent < total && sent - done < WINDOW) {
                transmit(Op.UPDATE_DATA, sent and 0xffff, 0, image.piece(sent))
                sent++
            }
            await(Op.UPDATE_DATA, done and 0xffff, 20.seconds).ok()
            done++
            onProgress(minOf(done * LocalLink.MAX_DATA, image.size), image.size)
        }
        exchange(Op.UPDATE_END, timeout = 60.seconds).ok()
        Unit
    }

    private suspend fun call(op: Op, data: ByteArray = ByteArray(0)): Reply = lock.withLock { exchange(op, data = data).ok() }

    private suspend fun exchange(op: Op, seq: Int = 0, total: Int = 0, data: ByteArray = ByteArray(0), timeout: Duration = 10.seconds): Reply {
        transmit(op, seq, total, data)
        return await(op, seq, timeout)
    }

    private suspend fun transmit(op: Op, seq: Int, total: Int, data: ByteArray) {
        packetId = if (packetId == UInt.MAX_VALUE) 1u else packetId + 1u
        port.send(Wire.packet(node, packetId, LocalLink.request(op, seq, total, data)))
    }

    private suspend fun await(op: Op, seq: Int, timeout: Duration): Reply = withTimeoutOrNull(timeout) {
        while (true) {
            val reply = withTimeoutOrNull(POLL) { replies.receive() }
            if (reply == null) port.poll()
            // Anything else is a late answer to a request that was given up.
            else if (reply.op == op.code && reply.seq == seq) return@withTimeoutOrNull reply
        }
        @Suppress("UNREACHABLE_CODE")
        null
    } ?: throw UnitException.NoAnswer(op)

    private fun Reply.ok(): Reply {
        if (status != Status.OK) throw UnitException.Refused(Op.entries.first { it.code == op }, status)
        return this
    }

    private fun pieces(size: Int) = (size + LocalLink.MAX_DATA - 1) / LocalLink.MAX_DATA
    private fun ByteArray.piece(i: Int) = copyOfRange(i * LocalLink.MAX_DATA, minOf((i + 1) * LocalLink.MAX_DATA, size))

    companion object {
        const val MAX_QUESTION = 200
        /** Meshtastic's "configuration only" nonce: the unit leaves out the list of nodes. */
        private val HANDSHAKE = 69420u
        /** The unit's Bluetooth queue holds three messages and drops the fourth without a word. */
        private const val WINDOW = 3
        private val POLL = 2.seconds
    }
}
