// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Goes through the whole app with the demo unit: alert, confirmation, language, question, update, restart. Leaves pictures behind. */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class DemoTest {
    @get:Rule
    val rule = createAndroidComposeRule<MainActivity>()

    private fun s(id: Int, vararg args: Any) = rule.activity.getString(id, *args)
    private fun tap(id: Int, vararg args: Any) = rule.onNodeWithText(s(id, *args)).performScrollTo().performClick()
    private fun waitFor(text: String, millis: Long = 10_000) = rule.waitUntilAtLeastOneExists(hasText(text, substring = true), millis)
    private fun picture(name: String) {
        rule.waitForIdle()
        val dir = rule.activity.getExternalFilesDir("pictures")!!
        File(dir, "$name.png").outputStream().use { rule.onRoot().captureToImage().asAndroidBitmap().compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    fun wholeWay() {
        picture("1-connect")
        tap(R.string.connect_demo)
        waitFor(s(R.string.banner_demo))
        waitFor("Ukázka: Voda")
        picture("2-unit")
        tap(R.string.alert_confirm)
        waitFor(s(R.string.alert_confirmed))

        rule.onNodeWithText("English").performScrollTo().performClick()
        waitFor("Example: Tap water")

        tap(R.string.topic_2)
        rule.onNodeWithText(s(R.string.ask_send)).performScrollTo()
        picture("3-question")
        tap(R.string.ask_send)
        waitFor(s(R.string.ask_accepted))
        // Ten seconds later the app looks at what has become of both.
        waitFor(s(R.string.ask_arrived), 20_000)
        waitFor(s(R.string.alert_known))
        waitFor(s(R.string.report_received))

        rule.onNodeWithText(s(R.string.update_start, "1.1.0")).performScrollTo()
        picture("4-update")
        tap(R.string.update_start, "1.1.0")
        rule.waitUntil(20_000) { rule.activity.let { a -> androidx.lifecycle.ViewModelProvider(a)[HoldlineModel::class.java].state.value.update.let { it is UpdateState.Sending && it.percent > 30 } } }
        picture("5-sending")
        waitFor(s(R.string.update_done, "1.1.0"), 60_000)
        rule.onNodeWithText(s(R.string.update_done, "1.1.0")).performScrollTo()
        picture("6-done")
    }
}
