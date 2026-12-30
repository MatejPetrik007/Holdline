#!/usr/bin/env bash
# Build the whole firmware as a program on this computer, for unit.test.mjs. Linux only.
# SPDX-License-Identifier: GPL-3.0-only
#
#   firmware/household/unit-test/build.sh [build-dir]
#   UNIT=<the path it prints> node --test firmware/household/unit-test/unit.test.mjs
#
# The same upstream checkout, patches, module and core as the builds for the boards (apply-overlay.sh), with the
# throwaway keys of the test vectors. Needs the build tools of ../build.sh and on Ubuntu:
#   sudo apt-get install libbluetooth-dev libgpiod-dev libyaml-cpp-dev libjsoncpp-dev libssl-dev libusb-1.0-0-dev libi2c-dev libuv1-dev
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
household="$(cd "$here/.." && pwd)"
build="${1:-$household/../../build/unit-test}"
export HOLDLINE_VERSION="${HOLDLINE_VERSION:-0.0.0-dev}"
export PIP_CONSTRAINT="${PIP_CONSTRAINT:-$household/constraints-build.txt}"
export UV_CONSTRAINT="${UV_CONSTRAINT:-$household/constraints-build.txt}"
export PLATFORMIO_SETTING_ENABLE_TELEMETRY=0
# The tests live at the time of the test vectors, and a unit takes no clock from before its build.
now="$(sed -n 's/^now = //p' "$household/../protocol/test-vectors/vectors.txt")"
export SOURCE_DATE_EPOCH=$((now - 86400))

"$household/apply-overlay.sh" "$build" --dev-keys
git -C "$build" apply --whitespace=nowarn "$here/native.patch"
# Three libraries come from the PlatformIO registry, which does not always have them: a display driver and two parts that
# no unit has. The build does without. All the others are pinned archives.
sed -i -E '\#^[[:space:]]*[A-Za-z0-9_-]+/[^:]*@[0-9.]+$#d' "$build"/variants/native/portduino.ini "$build"/variants/native/portduino/platformio.ini
mkdir -p "$build/variants/native/holdline"
cp "$here"/{nicheGraphics.h,variant.h,platformio.ini} "$build/variants/native/holdline/"
(cd "$build" && pio run -e holdline-native)
ls "$(cd "$build" && pwd)"/.pio/build/holdline-native/meshtasticd
