#!/usr/bin/env bash
# Signs the app for the Releases page with the permanent keys: README.md, "The permanent Android keys".
# Android 8 to 16 checks the key "holdline" (ECDSA P-384). Android 17 and newer checks the pair "hybrid-classical"
# (ECDSA P-384) and "hybrid-pqc" (ML-DSA-65), and both signatures have to be right: APK Signature Scheme v3.2.
# Needs the Android build-tools 37 and Java 24, or newer.
# SPDX-License-Identifier: GPL-3.0-only
#
#   ANDROID_KEYSTORE_PASSWORD=<password> ANDROID_CERT_SHA512=<the three fingerprints> \
#     app/flutter/sign-release.sh <keystore> <app.apk> <signed.apk>
set -euo pipefail
die() { echo "sign-release.sh: $*" >&2; exit 1; }
[ $# = 3 ] || die "expected <keystore> <app.apk> <signed.apk>"
keystore="$1"
signed="$3"
# GitHub's runners bring Java 25 along, but start an older one.
if [ -n "${JAVA_HOME_25_X64:-}" ]; then export JAVA_HOME="$JAVA_HOME_25_X64" PATH="$JAVA_HOME_25_X64/bin:$PATH"; fi
apksigner="$(ls -d "${ANDROID_HOME:?}"/build-tools/* | sort -V | tail -1)/apksigner"
key=(--ks "$keystore" --ks-pass env:ANDROID_KEYSTORE_PASSWORD --ks-key-alias) # and the alias
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fingerprints() { # of these keys
  for alias; do
    keytool -exportcert -keystore "$keystore" -storepass:env ANDROID_KEYSTORE_PASSWORD -alias "$alias" | sha512sum | cut -d' ' -f1
  done | sort
}
signers() { # of the signed app, as Android with the API level $1 to $2 sees it
  # apksigner itself prints no SHA-512, but the certificates.
  "$apksigner" verify --print-certs-pem --min-sdk-version "$1" --max-sdk-version "$2" "$signed" \
    | awk '/BEGIN CERTIFICATE/ { pem = ""; next } /END CERTIFICATE/ { print pem; next } { pem = pem $0 }' \
    | while read -r pem; do base64 -d <<< "$pem" | sha512sum | cut -d' ' -f1; done | sort -u
}

keytool -list -keystore "$keystore" -storepass:env ANDROID_KEYSTORE_PASSWORD
# A release with a wrong key could never be updated, so stop before that.
known="$(grep -oE '[0-9a-f]{128}' <<< "${ANDROID_CERT_SHA512:?}" | sort || true)"
[ "$(fingerprints holdline hybrid-classical hybrid-pqc)" = "$known" ] || die "the keys do not have the fingerprints in ANDROID_CERT_SHA512"

# "holdline" vouches for the pair. A phone that knows the pair never goes back to "holdline" alone.
for alias in hybrid-classical hybrid-pqc; do
  "$apksigner" rotate --out "$work/$alias" --old-signer "${key[@]}" holdline --set-rollback false \
    --new-signer "${key[@]}" "$alias"
done
"$apksigner" sign --v4-signing-enabled false --out "$signed" "${key[@]}" holdline \
  --next-signer "${key[@]}" hybrid-classical --signer-lineage "$work/hybrid-classical" --hybrid-signer-role classical \
  --next-signer "${key[@]}" hybrid-pqc --signer-lineage "$work/hybrid-pqc" --hybrid-signer-role pqc \
  "$2"

"$apksigner" verify --print-certs "$signed"
[ "$(signers 26 36)" = "$(fingerprints holdline)" ] || die "Android 8 to 16 does not find the key holdline"
[ "$(signers 37 37)" = "$known" ] || die "Android 17 does not find all three keys"
echo "$signed has the signatures for Android 8 to 16 and for Android 17 and newer."
