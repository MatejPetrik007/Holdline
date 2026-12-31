// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cz.holdline.app.AlertState
import cz.holdline.app.AskState
import cz.holdline.app.R
import cz.holdline.app.ReportState
import cz.holdline.app.UiState
import cz.holdline.app.UpdateState
import cz.holdline.core.QuestionState
import cz.holdline.core.Release
import cz.holdline.core.Severity
import cz.holdline.core.UnitAlert
import cz.holdline.core.UnitClient
import cz.holdline.core.UnitInfo
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
fun UnitScreen(
    state: UiState,
    unit: UnitInfo,
    demo: Boolean,
    onDisconnect: () -> Unit,
    onConfirm: (UnitAlert) -> Unit,
    onAsk: (Int, String) -> Unit,
    onAskAgain: () -> Unit,
    onLanguage: (String) -> Unit,
    onCheck: () -> Unit,
    onUpdate: (Release) -> Unit,
) {
    val busy = state.update.busy
    val scroll = rememberScrollState()
    LaunchedEffect(state.update.urgent) { if (state.update.urgent) scroll.animateScrollTo(0) }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().widthIn(max = 560.dp).verticalScroll(scroll).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 40.dp),
        verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(stringResource(R.string.app_name), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
            TextButton(onClick = onDisconnect, enabled = !busy) { Text(stringResource(R.string.disconnect)) }
        }
        val banner = when {
            demo -> R.string.banner_demo
            unit.testKeys -> R.string.banner_test
            else -> null
        }
        if (banner != null || !unit.activated) Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            banner?.let { Banner(stringResource(it)) }
            if (!unit.activated) Banner(stringResource(R.string.banner_not_activated))
        }
        // The update comes first while it runs and when it has just ended: it needs the person's attention.
        if (state.update.urgent) UpdateSection(state.update, unit, onCheck, onUpdate)
        AlertSection(state.alert, confirms = unit.reports, enabled = !busy, onConfirm)
        if (unit.activated && !unit.router) AskSection(state.ask, enabled = !busy, onAsk, onAskAgain)
        if (!state.update.urgent) UpdateSection(state.update, unit, onCheck, onUpdate)
        state.report?.let { ReportSection(it) }
        LanguageSection(unit.language, enabled = !busy, onLanguage)
        Section(R.string.details_title) {
            Detail(R.string.details_version, unit.version.toString())
            Detail(R.string.details_id, "%08x".format(unit.unitId.toInt()))
            Detail(R.string.details_board, unit.board)
        }
    }
}

@Composable
private fun Section(title: Int, content: @Composable ColumnScope.() -> Unit) = Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
    Text(stringResource(title), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
    content()
}

@Composable
private fun Banner(text: String) {
    // Ink on paper turned round: nothing about the app may look like an alert.
    Surface(color = MaterialTheme.colorScheme.onSurface, contentColor = MaterialTheme.colorScheme.surface, shape = RoundedCornerShape(12.dp)) {
        Text(text, Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp), style = MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun Quiet(text: String) = Text(text, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)

@Composable
private fun Detail(label: Int, value: String) = Row {
    Text(stringResource(label), Modifier.weight(1f), color = MaterialTheme.colorScheme.onSurfaceVariant)
    Text(value)
}

// ---- alert
@Composable
private fun AlertSection(state: AlertState, confirms: Boolean, enabled: Boolean, onConfirm: (UnitAlert) -> Unit) = Column(
    verticalArrangement = Arrangement.spacedBy(12.dp),
) {
    Box(Modifier.semantics { liveRegion = LiveRegionMode.Assertive }) {
        when (state) {
            is AlertState.Shown -> AlertBlock(state.alert)
            AlertState.Loading, AlertState.None -> Surface(
                color = MaterialTheme.colorScheme.surfaceContainer,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                shape = RoundedCornerShape(16.dp),
            ) {
                Text(
                    stringResource(if (state == AlertState.None) R.string.alert_none else R.string.alert_title),
                    Modifier.fillMaxWidth().padding(20.dp), style = MaterialTheme.typography.headlineSmall,
                    color = if (state == AlertState.None) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.outline,
                )
            }
            AlertState.Unsupported -> Banner(stringResource(R.string.alert_unsupported))
        }
    }
    if (state is AlertState.Shown && confirms && !state.alert.expired) Confirmation(state.alert, enabled) { onConfirm(state.alert) }
    if (state != AlertState.Unsupported) Quiet(stringResource(R.string.alert_note))
}

@Composable
private fun Confirmation(alert: UnitAlert, enabled: Boolean, onConfirm: () -> Unit) {
    if (alert.confirmed) {
        Text(
            stringResource(if (alert.known) R.string.alert_known else R.string.alert_confirmed),
            Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.primary,
        )
        return
    }
    Button(onClick = onConfirm, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = enabled) { Text(stringResource(R.string.alert_confirm)) }
    Quiet(stringResource(R.string.alert_confirm_note))
}

@Composable
private fun AlertBlock(alert: UnitAlert) {
    val colors = LocalAlertColors.current
    val scheme = MaterialTheme.colorScheme
    val (background, foreground) = when {
        alert.expired -> scheme.surfaceContainerHigh to scheme.onSurface
        alert.severity == Severity.DANGER -> colors.danger to colors.onDanger
        alert.severity == Severity.WARNING -> colors.warning to colors.onWarning
        else -> scheme.primaryContainer to scheme.onPrimaryContainer
    }
    Surface(color = background, contentColor = foreground, shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            val level = when (alert.severity) { Severity.DANGER -> R.string.alert_danger; Severity.WARNING -> R.string.alert_warning; Severity.INFO -> R.string.alert_info }
            Text(stringResource(level), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
            if (alert.expired) Text(stringResource(R.string.alert_expired, alert.expiresAt.shown()), style = MaterialTheme.typography.titleMedium)
            Text(alert.text, style = MaterialTheme.typography.headlineSmall)
            Column {
                Text(stringResource(R.string.alert_issued, alert.issuedAt.shown()), style = MaterialTheme.typography.bodyMedium)
                if (!alert.expired) Text(stringResource(R.string.alert_until, alert.expiresAt.shown()), style = MaterialTheme.typography.bodyMedium)
                if (alert.original) Text(stringResource(R.string.alert_original, alert.language.uppercase()), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
private fun Instant.shown(): String =
    DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT).withLocale(LocalConfiguration.current.locales[0]).withZone(ZoneId.systemDefault()).format(this)

// ---- question
/** Topic 1 was medical help. It is not offered: a question can wait for hours. */
private const val FIRST_TOPIC = 2
private val topics = listOf(
    R.string.topic_2 to R.string.topic_2_text, R.string.topic_3 to R.string.topic_3_text,
    R.string.topic_4 to R.string.topic_4_text, R.string.topic_5 to R.string.topic_5_text,
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AskSection(state: AskState, enabled: Boolean, onAsk: (Int, String) -> Unit, onAskAgain: () -> Unit) = Section(R.string.ask_title) {
    Text(stringResource(R.string.ask_112), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.error)
    if (state is AskState.Accepted) {
        val progress = when (state.state) {
            QuestionState.WAITING -> R.string.ask_accepted
            QuestionState.SENT -> R.string.ask_sent
            QuestionState.ARRIVED -> R.string.ask_arrived
            QuestionState.ANSWERED -> R.string.ask_answered
        }
        Text(stringResource(progress), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        OutlinedButton(onClick = onAskAgain) { Text(stringResource(R.string.ask_again)) }
        return@Section
    }
    var topic by rememberSaveable { mutableIntStateOf(0) } // 0 = free text, as in the protocol
    var text by rememberSaveable { mutableStateOf("") }
    val prepared = topics.map { stringResource(it.second) }
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        topics.forEachIndexed { i, (label, _) ->
            val number = i + FIRST_TOPIC
            FilterChip(
                selected = topic == number, enabled = enabled,
                onClick = {
                    // A prepared sentence may be replaced, the person's own words may not.
                    val own = text.isNotBlank() && text !in prepared
                    topic = if (topic == number) 0 else number
                    if (!own) text = if (topic == 0) "" else prepared[i]
                },
                label = { Text(stringResource(label)) },
            )
        }
    }
    val length = text.trim().toByteArray().size
    OutlinedTextField(
        value = text, onValueChange = { text = it }, enabled = enabled, minLines = 2,
        modifier = Modifier.fillMaxWidth(), label = { Text(stringResource(R.string.ask_hint)) },
        isError = length > UnitClient.MAX_QUESTION,
        // The limit is in bytes: a letter with a diacritic counts as two.
        supportingText = { if (length > UnitClient.MAX_QUESTION / 2) Text(stringResource(R.string.ask_length, length, UnitClient.MAX_QUESTION)) },
    )
    Quiet(stringResource(R.string.ask_privacy))
    if (state is AskState.Problem) Text(state.message.text(), Modifier.semantics { liveRegion = LiveRegionMode.Assertive }, color = MaterialTheme.colorScheme.error)
    Button(
        onClick = { onAsk(topic, text.trim()) }, Modifier.fillMaxWidth().heightIn(min = 52.dp),
        enabled = enabled && state != AskState.Sending && length in 1..UnitClient.MAX_QUESTION,
    ) { Text(stringResource(R.string.ask_send)) }
}

// ---- reports to the crisis centre
@Composable
private fun ReportSection(report: ReportState) = Section(R.string.report_title) {
    val news = listOfNotNull(
        report.last?.let { stringResource(R.string.report_last, it.shown()) } ?: stringResource(R.string.report_none),
        report.last?.let { stringResource(if (report.received) R.string.report_received else R.string.report_unconfirmed) },
        report.next?.let { stringResource(R.string.report_next, it.shown()) },
    )
    Text(if (report.on) news.joinToString(" ") else stringResource(R.string.report_off))
    if (report.on) Quiet(stringResource(R.string.report_note))
}

// ---- update
@Composable
private fun UpdateSection(state: UpdateState, unit: UnitInfo, onCheck: () -> Unit, onUpdate: (Release) -> Unit) = Section(R.string.update_title) {
    if (state.busy) {
        val view = LocalView.current
        DisposableEffect(view) {
            view.keepScreenOn = true
            onDispose { view.keepScreenOn = false }
        }
    }
    val live = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
    when (state) {
        UpdateState.Checking -> Quiet(stringResource(R.string.update_checking))
        UpdateState.UpToDate -> Quiet(stringResource(R.string.update_none))
        is UpdateState.Available -> {
            Text(stringResource(R.string.update_available, state.release.versionText, "%.1f".format(LocalConfiguration.current.locales[0], state.release.size / 1e6)))
            state.release.notes[LocalConfiguration.current.locales[0].language]?.let { Quiet(it) }
            Quiet(stringResource(R.string.update_keep))
            Button(onClick = { onUpdate(state.release) }, Modifier.fillMaxWidth().heightIn(min = 52.dp)) { Text(stringResource(R.string.update_start, state.release.versionText)) }
        }
        UpdateState.Downloading -> Running(stringResource(R.string.update_downloading), null)
        is UpdateState.Sending -> Running(stringResource(R.string.update_sending, state.percent), state.percent)
        UpdateState.Restarting -> Running(stringResource(R.string.update_restarting), null)
        is UpdateState.Done -> Text(stringResource(R.string.update_done, state.version), live, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
        is UpdateState.Failed -> {
            Text(state.message.text(), live, color = MaterialTheme.colorScheme.error)
            OutlinedButton(onClick = { state.release?.let(onUpdate) ?: onCheck() }) { Text(stringResource(R.string.retry)) }
        }
    }
}

@Composable
private fun Running(what: String, percent: Int?) {
    Text(what, style = MaterialTheme.typography.titleMedium)
    if (percent == null) LinearProgressIndicator(Modifier.fillMaxWidth()) else LinearProgressIndicator({ percent / 100f }, Modifier.fillMaxWidth())
    Quiet(stringResource(R.string.update_keep))
}

// ---- language
@Composable
private fun LanguageSection(current: String, enabled: Boolean, onLanguage: (String) -> Unit) = Section(R.string.language_title) {
    val languages = listOf("cs" to "Čeština", "pl" to "Polski", "en" to "English")
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
        languages.forEachIndexed { i, (code, name) ->
            SegmentedButton(
                selected = code == current, onClick = { onLanguage(code) }, enabled = enabled,
                shape = SegmentedButtonDefaults.itemShape(i, languages.size),
            ) { Text(name) }
        }
    }
    Quiet(stringResource(R.string.language_note))
}
