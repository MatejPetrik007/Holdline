// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import cz.holdline.app.Link
import cz.holdline.app.Message
import cz.holdline.app.R
import cz.holdline.app.ble.FoundUnit

@Composable
fun ConnectScreen(link: Link, onSearch: () -> Unit, onConnect: (FoundUnit) -> Unit, onDemo: () -> Unit, onCancel: () -> Unit, onOpenSettings: () -> Unit) {
    Column(
        Modifier.fillMaxSize().widthIn(max = 560.dp).verticalScroll(rememberScrollState()).safeDrawingPadding().padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp),
    ) {
        Text(stringResource(R.string.app_name), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary)
        Text(stringResource(R.string.connect_title), Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineLarge)
        when (link) {
            is Link.Connecting -> Waiting(stringResource(R.string.connect_connecting, link.name), stringResource(R.string.connect_pin), onCancel)
            is Link.Searching ->
                if (link.found.isEmpty()) Waiting(stringResource(R.string.connect_searching), stringResource(R.string.connect_none), onCancel)
                else {
                    Column { link.found.forEach { UnitRow(it) { onConnect(it) } } }
                    Text(stringResource(R.string.connect_pin), color = MaterialTheme.colorScheme.onSurfaceVariant)
                    TextButton(onClick = onCancel) { Text(stringResource(R.string.cancel)) }
                }
            else -> {
                Text(stringResource(R.string.connect_intro), color = MaterialTheme.colorScheme.onSurfaceVariant)
                (link as? Link.Idle)?.error?.let { Problem(it, onOpenSettings) }
                Button(onClick = onSearch, Modifier.fillMaxWidth().heightIn(min = 56.dp)) { Text(stringResource(R.string.connect_search), style = MaterialTheme.typography.titleMedium) }
                TextButton(onClick = onDemo, Modifier.fillMaxWidth()) { Text(stringResource(R.string.connect_demo)) }
            }
        }
    }
}

@Composable
private fun Waiting(what: String, hint: String, onCancel: () -> Unit) {
    Row(Modifier.semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        CircularProgressIndicator(Modifier.size(28.dp), strokeWidth = 3.dp)
        Text(what, style = MaterialTheme.typography.titleMedium)
    }
    Text(hint, color = MaterialTheme.colorScheme.onSurfaceVariant)
    OutlinedButton(onClick = onCancel) { Text(stringResource(R.string.cancel)) }
}

@Composable
private fun Problem(message: Message, onOpenSettings: () -> Unit) {
    Surface(color = MaterialTheme.colorScheme.errorContainer, contentColor = MaterialTheme.colorScheme.onErrorContainer, shape = RoundedCornerShape(12.dp)) {
        Column(Modifier.fillMaxWidth().padding(16.dp).semantics { liveRegion = LiveRegionMode.Assertive }) {
            Text(message.text())
            if (message.id == R.string.bluetooth_denied) TextButton(onClick = onOpenSettings) { Text(stringResource(R.string.open_settings)) }
        }
    }
}

@Composable
private fun UnitRow(unit: FoundUnit, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clickable(role = Role.Button, onClick = onClick).heightIn(min = 64.dp).padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(unit.name, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge)
        val bars = when { unit.rssi > -60 -> 4; unit.rssi > -72 -> 3; unit.rssi > -84 -> 2; else -> 1 }
        val on = MaterialTheme.colorScheme.primary
        val off = MaterialTheme.colorScheme.outlineVariant
        Canvas(Modifier.size(26.dp, 20.dp)) {
            val width = size.width / 5.5f
            repeat(4) { i ->
                val height = size.height * (i + 1) / 4
                drawRoundRect(if (i < bars) on else off, Offset(i * width * 1.5f, size.height - height), Size(width, height), CornerRadius(width / 3))
            }
        }
    }
    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
}
