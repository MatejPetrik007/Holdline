// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.app.Application
import android.bluetooth.BluetoothManager
import android.util.Log
import androidx.annotation.StringRes
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import cz.holdline.app.ble.BleException
import cz.holdline.app.ble.BleUnit
import cz.holdline.app.ble.FoundUnit
import cz.holdline.app.ble.PairingFailed
import cz.holdline.app.ble.findUnits
import cz.holdline.core.AskResult
import cz.holdline.core.BadFirmware
import cz.holdline.core.DemoUnit
import cz.holdline.core.Firmware
import cz.holdline.core.QuestionState
import cz.holdline.core.Release
import cz.holdline.core.Status
import cz.holdline.core.UnitAlert
import cz.holdline.core.UnitClient
import cz.holdline.core.UnitException
import cz.holdline.core.UnitInfo
import cz.holdline.core.UnitPort
import cz.holdline.core.Version
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.io.IOException
import java.time.Instant
import kotlin.time.Duration.Companion.minutes
import kotlin.time.Duration.Companion.seconds
import kotlin.time.toJavaDuration

/** A text of the app with its arguments, so that the state does not depend on a language. */
data class Message(@param:StringRes val id: Int, val args: List<Any> = emptyList())

sealed interface Link {
    data class Idle(val error: Message? = null) : Link
    data class Searching(val found: List<FoundUnit> = emptyList()) : Link
    data class Connecting(val name: String) : Link
    data class Connected(val demo: Boolean) : Link
}

sealed interface AlertState {
    data object Loading : AlertState
    data object None : AlertState
    data object Unsupported : AlertState
    data class Shown(val alert: UnitAlert) : AlertState
}

sealed interface AskState {
    data object Ready : AskState
    data object Sending : AskState
    /** The unit has the question. [state] says how far it has come since, if the unit's firmware tells. */
    data class Accepted(val state: QuestionState = QuestionState.WAITING) : AskState
    data class Problem(val message: Message) : AskState
}

sealed interface UpdateState {
    data object Checking : UpdateState
    data object UpToDate : UpdateState
    data class Available(val release: Release) : UpdateState
    data object Downloading : UpdateState
    data class Sending(val percent: Int) : UpdateState
    data object Restarting : UpdateState
    data class Done(val version: Version) : UpdateState
    /** [release] can be tried again, when there is one. */
    data class Failed(val message: Message, val release: Release? = null) : UpdateState

    val busy get() = this is Downloading || this is Sending || this is Restarting

    /** Running, or just ended: the person is waiting for exactly this. */
    val urgent get() = busy || this is Done || (this is Failed && release != null)
}

/** The unit's reports to the crisis centre, by the phone's clock. */
data class ReportState(val on: Boolean, val received: Boolean = false, val last: Instant? = null, val next: Instant? = null)

data class UiState(
    val link: Link = Link.Idle(),
    val unit: UnitInfo? = null,
    val alert: AlertState = AlertState.Loading,
    val ask: AskState = AskState.Ready,
    val update: UpdateState = UpdateState.Checking,
    /** Null as long as the unit has not told, or when its firmware does not know reports. */
    val report: ReportState? = null,
)

class HoldlineModel(app: Application) : AndroidViewModel(app) {
    private val _state = MutableStateFlow(UiState())
    val state: StateFlow<UiState> = _state.asStateFlow()

    private val store by lazy { ReleaseStore(app) }
    private val adapter get() = getApplication<Application>().getSystemService(BluetoothManager::class.java)?.adapter

    /** How to reach the unit, also again after its restart. */
    private class Source(val demo: Boolean, val open: suspend (CoroutineScope) -> UnitPort)

    private class Live(val port: UnitPort, val client: UnitClient, val info: UnitInfo, val scope: CoroutineScope) {
        /** The unit's number of the question asked last. */
        @Volatile
        var question: UInt? = null

        fun close() {
            (port as? BleUnit)?.close()
            scope.cancel()
        }
    }

    private var source: Source? = null
    private var live: Live? = null
    private var linkJob: Job? = null
    private var updateJob: Job? = null

    // ---- finding and connecting
    fun search() {
        val bluetooth = adapter ?: return fail(R.string.bluetooth_missing)
        if (!bluetooth.isEnabled) return fail(R.string.bluetooth_off)
        restart {
            _state.value = UiState(Link.Searching())
            try {
                bluetooth.findUnits().collect { found -> _state.value = UiState(Link.Searching(found)) }
            } catch (e: BleException) {
                Log.w(TAG, "search", e)
                fail(R.string.bluetooth_off)
            }
        }
    }

    fun connect(unit: FoundUnit) {
        val bluetooth = adapter ?: return fail(R.string.bluetooth_missing)
        connect(unit.name, Source(demo = false) { scope -> BleUnit.connect(getApplication(), bluetooth, unit.address, scope) })
    }

    fun connectDemo() {
        val flash = DemoUnit.State()
        connect("Demo", Source(demo = true) { scope -> DemoUnit(scope, state = flash) })
    }

    fun disconnect(error: Message? = null) {
        linkJob?.cancel()
        updateJob?.cancel()
        live?.close()
        live = null
        source = null
        _state.value = UiState(Link.Idle(error))
    }

    fun fail(@StringRes message: Int) = disconnect(Message(message))

    private fun connect(name: String, to: Source) = restart {
        _state.value = UiState(Link.Connecting(name))
        source = to
        try {
            use(open(to))
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Log.w(TAG, "connect", e)
            disconnect(Message(if (e is PairingFailed) R.string.error_pairing else R.string.error_connect))
        }
    }

    private fun restart(block: suspend CoroutineScope.() -> Unit) {
        disconnect()
        linkJob = viewModelScope.launch(block = block)
    }

    private suspend fun open(to: Source): Live {
        val scope = CoroutineScope(SupervisorJob(viewModelScope.coroutineContext[Job]) + Dispatchers.Default)
        var port: UnitPort? = null
        try {
            port = to.open(scope)
            val client = UnitClient(port, scope)
            return Live(port, client, client.open(), scope)
        } catch (e: Throwable) {
            (port as? BleUnit)?.close()
            scope.cancel()
            throw e
        }
    }

    /** From here on [now] is the connection of the screen. */
    private fun use(now: Live) {
        live = now
        val demo = source?.demo == true
        _state.update { it.copy(link = Link.Connected(demo), unit = now.info) }
        // After the update the result stays on the screen instead of a new check.
        if (!_state.value.update.busy) checkForUpdate()
        now.scope.launch {
            try {
                while (true) {
                    refresh(now)
                    // At once when the unit has something new; every half a minute for what it does not tell by itself.
                    withTimeoutOrNull(30.seconds) { now.client.news.first() }
                }
            } catch (e: UnitException) {
                Log.i(TAG, "refresh", e)
            }
        }
        viewModelScope.launch {
            now.client.awaitEnd()
            // An update ends the connection on purpose and deals with it itself.
            if (live === now && !_state.value.update.busy) disconnect(Message(R.string.error_lost))
        }
    }

    // ---- alert, language, question
    private suspend fun refresh(now: Live) {
        val shown = try {
            now.client.alert()?.let(AlertState::Shown) ?: AlertState.None
        } catch (e: UnitException.Refused) {
            if (e.status == Status.UNSUPPORTED) AlertState.Unsupported else throw e
        } catch (e: UnitException.NoAnswer) {
            return // the next round asks again
        }
        _state.update { it.copy(alert = shown) }
        if (now.info.reports) refreshReports(now)
    }

    /** What has become of the last question, and the unit's reports to the crisis centre. */
    private suspend fun refreshReports(now: Live) {
        try {
            val asked = now.question?.takeIf { _state.value.ask is AskState.Accepted }
            val question = asked?.let { id -> now.client.questions().find { it.id == id } }
            val report = now.client.report()
            val time = Instant.now()
            _state.update {
                it.copy(
                    ask = if (question != null && it.ask is AskState.Accepted) AskState.Accepted(question.state) else it.ask,
                    report = ReportState(
                        report.on, report.received,
                        last = report.sentAgo?.let { ago -> time - ago.toJavaDuration() }, next = report.next?.let { wait -> time + wait.toJavaDuration() },
                    ),
                )
            }
        } catch (e: UnitException.Disconnected) {
            throw e
        } catch (e: UnitException) {
            Log.i(TAG, "reports", e) // the next round asks again
        }
    }

    /** The person has read the alert. The unit tells the crisis centre with its next report. */
    fun confirm(alert: UnitAlert) {
        val now = live ?: return
        viewModelScope.launch {
            try {
                try {
                    now.client.confirm(alert)
                } catch (e: UnitException.Refused) {
                    Log.w(TAG, "confirm", e) // the alert has just ended, which the screen then shows
                }
                refresh(now)
            } catch (e: UnitException) {
                Log.w(TAG, "confirm", e)
            }
        }
    }

    fun setLanguage(code: String) {
        val now = live ?: return
        viewModelScope.launch {
            try {
                now.client.setLanguage(code)
                val info = now.client.info()
                _state.update { it.copy(unit = info) }
                refresh(now)
            } catch (e: UnitException) {
                Log.w(TAG, "language", e)
            }
        }
    }

    fun ask(category: Int, text: String) {
        val now = live ?: return
        _state.update { it.copy(ask = AskState.Sending) }
        viewModelScope.launch {
            val result = try {
                when (val r = now.client.ask(category, text)) {
                    AskResult.Accepted -> AskState.Accepted()
                    is AskResult.Wait -> AskState.Problem(Message(R.string.ask_wait, listOf((r.seconds + 59) / 60)))
                }
            } catch (e: UnitException) {
                AskState.Problem(message(e))
            }
            _state.update { it.copy(ask = result) }
            if (result is AskState.Accepted && now.info.reports) follow(now)
        }
    }

    /** Notes which question it was and looks at it sooner than usual: the unit sends it within seconds. */
    private fun follow(now: Live) = now.scope.launch {
        try {
            now.question = now.client.questions().firstOrNull()?.id
            delay(10.seconds)
            refresh(now)
        } catch (e: UnitException) {
            Log.i(TAG, "question", e) // the next round asks again
        }
    }

    fun askAgain() = _state.update { it.copy(ask = AskState.Ready) }

    // ---- update
    fun checkForUpdate() {
        val now = live ?: return
        val demo = source?.demo == true
        _state.update { it.copy(update = UpdateState.Checking) }
        viewModelScope.launch {
            val result = try {
                val releases = if (demo) listOf(DemoUnit.firmware().release) else store.list()
                Release.newestFor(now.info, releases)?.let(UpdateState::Available) ?: UpdateState.UpToDate
            } catch (e: IOException) {
                Log.i(TAG, "releases", e)
                UpdateState.Failed(Message(R.string.error_offline))
            }
            if (live === now) _state.update { it.copy(update = result) }
        }
    }

    fun startUpdate(release: Release) {
        val from = source ?: return
        val now = live ?: return
        if (_state.value.update.busy) return
        fun show(update: UpdateState) = _state.update { it.copy(update = update) }
        show(UpdateState.Downloading)
        updateJob = viewModelScope.launch {
            try {
                val firmware = if (from.demo) DemoUnit.firmware() else store.download(release)
                show(UpdateState.Sending(0))
                send(firmware, now) { show(UpdateState.Sending(it)) }
                show(UpdateState.Restarting)
                withTimeoutOrNull(20.seconds) { now.client.awaitEnd() }
                now.close()
                val after = comeBack(from) ?: return@launch disconnect(Message(R.string.update_unconfirmed))
                after.question = now.question
                use(after)
                val version = after.info.version
                show(if (version == release.version) UpdateState.Done(version) else UpdateState.Failed(Message(R.string.update_unchanged, listOf(version)), release))
            } catch (e: CancellationException) {
                throw e
            } catch (e: IOException) {
                show(UpdateState.Failed(Message(R.string.error_offline), release))
            } catch (e: BadFirmware) {
                Log.w(TAG, "update", e)
                show(UpdateState.Failed(Message(R.string.error_signature), release))
            } catch (e: UnitException) {
                Log.w(TAG, "update", e)
                if (e is UnitException.Disconnected) disconnect(message(e)) else show(UpdateState.Failed(message(e), release))
            }
        }
    }

    private suspend fun send(firmware: Firmware, to: Live, onPercent: (Int) -> Unit) {
        var secondTry = false
        while (true) {
            var all = false
            try {
                to.client.update(firmware) { sent, total ->
                    all = sent == total
                    onPercent((100L * sent / total).toInt())
                }
                return
            } catch (e: UnitException.Refused) {
                throw e
            } catch (e: UnitException) {
                // With every byte delivered, only the answer to the last request is missing. The version after the restart tells.
                if (all) return
                if (secondTry || e is UnitException.Disconnected) throw e
                secondTry = true
            }
        }
    }

    /** The unit needs a moment to start; e-paper boards take longer. */
    private suspend fun comeBack(from: Source): Live? = withTimeoutOrNull(2.minutes) {
        while (true) {
            delay(if (from.demo) 1.seconds else 4.seconds)
            try {
                return@withTimeoutOrNull open(from)
            } catch (e: BleException) {
                Log.i(TAG, "not back yet", e)
            } catch (e: UnitException) {
                Log.i(TAG, "not back yet", e)
            }
        }
        @Suppress("UNREACHABLE_CODE")
        null
    }

    private fun message(e: UnitException) = when (e) {
        is UnitException.Disconnected -> Message(R.string.error_lost)
        is UnitException.NoAnswer -> Message(R.string.error_no_answer)
        is UnitException.Refused -> if (e.status == Status.NOT_PROVISIONED) Message(R.string.banner_not_activated) else Message(R.string.error_refused, listOf(e.status.name))
    }

    override fun onCleared() {
        live?.close()
    }

    private companion object {
        const val TAG = "Holdline"
    }
}
