// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.app

import android.content.Context
import cz.holdline.core.BadFirmware
import cz.holdline.core.Firmware
import cz.holdline.core.PublisherKeys
import cz.holdline.core.Release
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.net.URL
import javax.net.ssl.HttpsURLConnection

/** Signed releases from the website. What has been downloaded once stays on the phone and works without the internet. */
class ReleaseStore(context: Context) {
    private val folder = File(context.filesDir, "releases")
    private val keys = PublisherKeys.parse(context.assets.open("pubkey.json").use { it.readBytes().decodeToString() })

    suspend fun list(): List<Release> = withContext(Dispatchers.IO) {
        val saved = File(folder, "releases.json")
        val json = try {
            get("releases.json", 4 shl 20).also { saved.replace(it) }
        } catch (e: IOException) {
            if (!saved.exists()) throw e
            saved.readBytes()
        }
        Release.list(json.decodeToString())
    }

    /** Throws [IOException] without the internet and [BadFirmware] when the files are not what the publisher signed. */
    suspend fun download(release: Release): Firmware = withContext(Dispatchers.IO) {
        val dir = File(folder, release.sha256)
        runCatching { read(dir) }.getOrNull()?.let { return@withContext it }
        val files = mapOf("manifest.json" to (64 shl 10), "manifest.sig" to (64 shl 10), "firmware.bin" to release.size)
            .mapValues { (name, limit) -> get("${release.path}/$name", limit) }
        val firmware = Firmware.verify(files.getValue("manifest.json"), files.getValue("manifest.sig"), files.getValue("firmware.bin"), keys)
        // The list on the website is not signed; the manifest is. They have to speak of the same release.
        if (firmware.release.board != release.board || firmware.release.version != release.version) throw BadFirmware("the manifest is for another release")
        folder.listFiles { f -> f.isDirectory }?.forEach { it.deleteRecursively() }
        files.forEach { (name, bytes) -> File(dir, name).replace(bytes) }
        firmware
    }

    private fun read(dir: File) =
        Firmware.verify(File(dir, "manifest.json").readBytes(), File(dir, "manifest.sig").readBytes(), File(dir, "firmware.bin").readBytes(), keys)

    private fun File.replace(bytes: ByteArray) {
        parentFile?.mkdirs()
        val part = File(path + ".part")
        part.writeBytes(bytes)
        if (!part.renameTo(this)) throw IOException("cannot write $name")
    }

    private fun get(path: String, limit: Int): ByteArray {
        val connection = URL(SITE + path).openConnection() as HttpsURLConnection
        try {
            connection.connectTimeout = 15_000
            connection.readTimeout = 30_000
            if (connection.responseCode != 200) throw IOException("$path: HTTP ${connection.responseCode}")
            connection.inputStream.use { input ->
                val out = java.io.ByteArrayOutputStream()
                val buffer = ByteArray(32 shl 10)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) return out.toByteArray()
                    out.write(buffer, 0, n)
                    if (out.size() > limit) throw IOException("$path is too large")
                }
                @Suppress("UNREACHABLE_CODE")
                throw IOException()
            }
        } finally {
            connection.disconnect()
        }
    }

    private companion object {
        const val SITE = "https://holdline.cz/"
    }
}
