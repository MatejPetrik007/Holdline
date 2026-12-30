// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.graphics.Bitmap
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import cz.holdline.app.ble.FoundUnit
import cz.holdline.app.ui.HoldlineApp
import cz.holdline.core.QuestionState
import cz.holdline.core.Severity
import cz.holdline.core.UnitAlert
import cz.holdline.core.UnitInfo
import cz.holdline.core.Version
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.time.Instant

/** The screens that the demo unit does not reach. */
@RunWith(AndroidJUnit4::class)
class StatesTest {
    @get:Rule
    val rule = createComposeRule()
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private fun s(id: Int, vararg args: Any) = context.getString(id, *args)
    private val unit = UnitInfo(true, false, true, false, 0x0a0b0c0du, Version(1, 2, 0), "cs", Version(1, 2, 0), "heltec-wireless-paper")
    private fun alert(expired: Boolean = false, original: Boolean = false, confirmed: Boolean = false) = UnitAlert(
        1u, Severity.DANGER, expired, original, confirmed, known = false, Instant.parse("2026-12-25T16:57:00Z"), Instant.parse("2026-12-25T22:00:00Z"), if (original) "pl" else "cs",
        if (original) "Wyciek chloru. Zamknij okna i nie wychodź z domu." else "Únik chloru. Zavřete okna a nevycházejte ven.",
    )

    @Test
    fun states() {
        var state by mutableStateOf(UiState())
        rule.setContent { HoldlineApp(state, {}, {}, {}, {}, {}, {}, { _, _ -> }, {}, {}, {}, {}) }
        fun show(name: String, next: UiState, vararg visible: String) {
            state = next
            rule.waitForIdle()
            visible.forEach { rule.onNodeWithText(it).performScrollTo().assertIsDisplayed() }
            File(context.getExternalFilesDir("pictures")!!, "$name.png").outputStream().use { rule.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
        val connected = Link.Connected(demo = false)
        show("7-found", UiState(Link.Searching(listOf(FoundUnit("Meshtastic_a1b2", "1", -52), FoundUnit("Meshtastic_09ff", "2", -88)))), "Meshtastic_a1b2")
        show("8-denied", UiState(Link.Idle(Message(R.string.bluetooth_denied))), s(R.string.open_settings))
        show("9-danger", UiState(connected, unit, AlertState.Shown(alert()), update = UpdateState.UpToDate, report = ReportState(on = true)), s(R.string.alert_danger), s(R.string.alert_confirm), s(R.string.report_note))
        show("d-confirmed", UiState(connected, unit, AlertState.Shown(alert(confirmed = true)), AskState.Accepted(QuestionState.ARRIVED), report = ReportState(on = false)), s(R.string.alert_confirmed), s(R.string.ask_arrived), s(R.string.report_off))
        rule.onNodeWithText(s(R.string.alert_confirm)).assertDoesNotExist()
        // Older firmware knows no confirmations. A button without an effect would be a lie.
        show("e-older", UiState(connected, unit.copy(reports = false), AlertState.Shown(alert())), s(R.string.alert_danger))
        rule.onNodeWithText(s(R.string.alert_confirm)).assertDoesNotExist()
        show("a-expired", UiState(connected, unit.copy(testKeys = true), AlertState.Shown(alert(expired = true, original = true)), update = UpdateState.Failed(Message(R.string.error_offline))), s(R.string.banner_test), s(R.string.alert_original, "PL"))
        rule.onNodeWithText(s(R.string.alert_confirm)).assertDoesNotExist()
        show("b-sending", UiState(connected, unit, AlertState.None, update = UpdateState.Sending(37)), s(R.string.update_sending, 37))
        rule.onNodeWithText(s(R.string.disconnect)).assertIsNotEnabled()
        // A unit that is not activated sends no questions, so the app does not offer any.
        show("c-not-activated", UiState(connected, unit.copy(activated = false), AlertState.None, update = UpdateState.UpToDate), s(R.string.banner_not_activated))
        rule.onNodeWithText(s(R.string.ask_send)).assertDoesNotExist()
    }
}
