// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import cz.holdline.app.Link
import cz.holdline.app.Message
import cz.holdline.app.UiState
import cz.holdline.app.ble.FoundUnit
import cz.holdline.core.Release
import cz.holdline.core.UnitAlert

@Composable
fun HoldlineApp(
    state: UiState,
    onSearch: () -> Unit,
    onConnect: (FoundUnit) -> Unit,
    onDemo: () -> Unit,
    onDisconnect: () -> Unit,
    onOpenSettings: () -> Unit,
    onConfirm: (UnitAlert) -> Unit,
    onAsk: (Int, String) -> Unit,
    onAskAgain: () -> Unit,
    onLanguage: (String) -> Unit,
    onCheck: () -> Unit,
    onUpdate: (Release) -> Unit,
) = HoldlineTheme {
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Box(contentAlignment = Alignment.TopCenter) {
            val unit = state.unit
            if (state.link is Link.Connected && unit != null) {
                // Back would end a running update, so it does nothing then.
                BackHandler { if (!state.update.busy) onDisconnect() }
                UnitScreen(state, unit, state.link.demo, onDisconnect, onConfirm, onAsk, onAskAgain, onLanguage, onCheck, onUpdate)
            } else {
                BackHandler(enabled = state.link !is Link.Idle) { onDisconnect() }
                ConnectScreen(state.link, onSearch, onConnect, onDemo, onDisconnect, onOpenSettings)
            }
        }
    }
}

@Composable
fun Message.text(): String = stringResource(id, *args.toTypedArray())
