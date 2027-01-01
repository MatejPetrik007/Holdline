// SPDX-License-Identifier: GPL-3.0-only
package cz.holdline.core

import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.params.MLDSAParameters
import org.bouncycastle.crypto.params.MLDSAPublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer
import org.bouncycastle.crypto.signers.MLDSASigner
import java.security.MessageDigest

/** hl::Version: "1.2.3", or "1.2.3-anything" for a pre-release, which sorts before 1.2.3. */
data class Version(val major: Int, val minor: Int, val patch: Int, val preRelease: Boolean = false) : Comparable<Version> {
    override fun compareTo(other: Version): Int =
        compareValuesBy(this, other, { it.major }, { it.minor }, { it.patch }, { !it.preRelease })

    override fun toString() = "$major.$minor.$patch" + if (preRelease) "-dev" else ""

    companion object {
        private val FORMAT = Regex("""(\d{1,5})\.(\d{1,5})\.(\d{1,5})(-.+)?""")

        fun parse(text: String): Version? {
            val (a, b, c, suffix) = FORMAT.matchEntire(text)?.destructured ?: return null
            // The unit packs a version into 32 bits and refuses one that does not fit.
            return Version(a.toInt(), b.toInt(), c.toInt(), suffix.isNotEmpty())
                .takeIf { it.major <= 1023 && it.minor <= 1023 && it.patch <= 2047 }
        }

        fun unpack(v: UInt) = Version((v shr 22).toInt(), ((v shr 12) and 1023u).toInt(), ((v shr 1) and 2047u).toInt(), v and 1u == 0u)
    }
}

/** One entry of releases.json on the website, or a manifest. */
data class Release(
    val board: String,
    val version: Version,
    val versionText: String,
    val size: Int,
    val sha512: String,
    /** Where the three files are, relative to the site. Empty in a manifest. */
    val path: String = "",
    val notes: Map<String, String> = emptyMap(),
) {
    /** The unit's own rules (hl::checkInstallable). */
    fun installableOn(unit: UnitInfo): Boolean =
        board == unit.board && version > unit.versionFloor && (!version.preRelease || unit.testKeys)

    companion object {
        /** Entries that make no sense are left out: one bad entry must not hide the others. */
        fun list(json: String): List<Release> = try {
            (Json.parseToJsonElement(json) as? JsonArray).orEmpty().mapNotNull { (it as? JsonObject)?.let(::of) }
                .filter { PATH.matches(it.path) }
        } catch (_: SerializationException) {
            emptyList()
        }

        fun newestFor(unit: UnitInfo, releases: List<Release>): Release? = releases.filter { it.installableOn(unit) }.maxByOrNull { it.version }

        internal fun of(o: JsonObject): Release? {
            if (o.text("name") != "holdline") return null
            val text = o.text("version") ?: return null
            // The first file is the application image, as in hl::verifyManifest.
            val file = (o["files"] as? JsonArray)?.firstOrNull() as? JsonObject ?: return null
            return Release(
                board = o.text("board") ?: return null,
                version = Version.parse(text) ?: return null,
                versionText = text,
                size = (file["size"] as? JsonPrimitive)?.intOrNull?.takeIf { it in 1..MAX_IMAGE } ?: return null,
                sha512 = file.text("sha512")?.takeIf { HASH.matches(it) } ?: return null,
                path = o.text("path").orEmpty(),
                notes = (o["notes"] as? JsonObject).orEmpty().mapNotNull { (k, v) -> (v as? JsonPrimitive)?.contentOrNull?.let { k to it } }.toMap(),
            )
        }

        private fun JsonObject.text(key: String) = (this[key] as? JsonPrimitive)?.takeIf { it.isString }?.content

        /** Larger than any application partition of the boards. */
        const val MAX_IMAGE = 8 * 1024 * 1024
        private val PATH = Regex("""releases/[A-Za-z0-9._-]+(/[A-Za-z0-9._-]+)*""")
        private val HASH = Regex("[0-9a-f]{128}")
    }
}

class PublisherKeys(val ed25519: ByteArray, val mldsa65: ByteArray) {
    companion object {
        /** site/pubkey.json */
        fun parse(json: String): PublisherKeys {
            val o = Json.parseToJsonElement(json) as JsonObject
            return PublisherKeys(o.hex("Ed25519", 32), o.hex("ML-DSA-65", 1952))
        }

        private fun JsonObject.hex(key: String, size: Int): ByteArray =
            requireNotNull((this[key] as? JsonPrimitive)?.content?.hexOrNull()?.takeIf { it.size == size }) { key }
    }
}

class BadFirmware(message: String) : Exception(message)

/** A downloaded release that has passed the same checks as on the website's Verify page. */
class Firmware private constructor(val release: Release, val manifest: ByteArray, val signature: ByteArray, val image: ByteArray) {
    companion object {
        /**
         * The unit checks all of this again and does not trust the app. The check here is for the person: a damaged or
         * false download shows up at once and not after ten minutes of Bluetooth.
         */
        fun verify(manifest: ByteArray, signature: ByteArray, image: ByteArray, keys: PublisherKeys): Firmware {
            val sig = try {
                Json.parseToJsonElement(signature.decodeToString()) as? JsonObject
            } catch (_: SerializationException) {
                null
            } ?: throw BadFirmware("the signature file cannot be read")
            fun hex(alg: String) = (sig[alg] as? JsonPrimitive)?.content?.hexOrNull() ?: throw BadFirmware("no $alg signature")

            val ed = Ed25519Signer().apply { init(false, Ed25519PublicKeyParameters(keys.ed25519, 0)); update(manifest, 0, manifest.size) }
            if (!ed.verifySignature(hex("Ed25519"))) throw BadFirmware("the Ed25519 signature is not valid")
            val pq = MLDSASigner().apply { init(false, MLDSAPublicKeyParameters(MLDSAParameters.ml_dsa_65, keys.mldsa65)); update(manifest, 0, manifest.size) }
            if (!pq.verifySignature(hex("ML-DSA-65"))) throw BadFirmware("the ML-DSA-65 signature is not valid")

            // Authentic from here on.
            val release = (Json.parseToJsonElement(manifest.decodeToString()) as? JsonObject)?.let(Release::of)
                ?: throw BadFirmware("the manifest cannot be read")
            if (image.size != release.size || sha512(image) != release.sha512) throw BadFirmware("the image is not the one that was signed")
            return Firmware(release, manifest, signature, image)
        }

        /** For [DemoUnit] only: nobody has signed it, and a real unit refuses it. */
        internal fun demo(release: Release, image: ByteArray) = Firmware(release, "{}".toByteArray(), "{}".toByteArray(), image)

        fun sha512(bytes: ByteArray): String = MessageDigest.getInstance("SHA-512").digest(bytes).toHex()
    }
}

internal fun ByteArray.toHex() = joinToString("") { "%02x".format(it) }

internal fun String.hexOrNull(): ByteArray? {
    if (length % 2 != 0 || any { it !in '0'..'9' && it !in 'a'..'f' }) return null
    return ByteArray(length / 2) { substring(2 * it, 2 * it + 2).toInt(16).toByte() }
}
