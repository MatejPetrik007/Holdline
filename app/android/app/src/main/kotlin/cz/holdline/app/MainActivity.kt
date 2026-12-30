// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.Manifest
import android.bluetooth.BluetoothAdapter
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.runtime.getValue
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cz.holdline.app.ui.HoldlineApp

class MainActivity : ComponentActivity() {
    private val model: HoldlineModel by viewModels()

    private val askPermission = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { granted ->
        if (granted.values.all { it }) search() else model.fail(R.string.bluetooth_denied)
    }
    private val askToEnable = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { model.search() }

    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        // The screens keep clear of the system bars themselves, so no veil is needed there.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.isNavigationBarContrastEnforced = false
        setContent {
            val state by model.state.collectAsStateWithLifecycle()
            HoldlineApp(
                state = state,
                onSearch = ::search,
                onConnect = model::connect,
                onDemo = model::connectDemo,
                onDisconnect = { model.disconnect() },
                onOpenSettings = {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
                },
                onConfirm = model::confirm,
                onAsk = model::ask,
                onAskAgain = model::askAgain,
                onLanguage = model::setLanguage,
                onCheck = model::checkForUpdate,
                onUpdate = model::startUpdate,
            )
        }
    }

    private fun search() {
        val needed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            listOf(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        }
        if (needed.any { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }) {
            askPermission.launch(needed.toTypedArray())
            return
        }
        val adapter = getSystemService(android.bluetooth.BluetoothManager::class.java)?.adapter
        if (adapter != null && !adapter.isEnabled) askToEnable.launch(Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)) else model.search()
    }
}
