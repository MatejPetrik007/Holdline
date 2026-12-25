#!/usr/bin/env bash
# Fetches the Flutter version that this app is built with. The commit is verified, so a moved tag cannot slip in.
# SPDX-License-Identifier: GPL-3.0-only
#
#   app/flutter/get-flutter.sh <dir>        then put <dir>/bin on the PATH
set -euo pipefail
version=3.50.4
commit=fd84ba6db81a704a5cc59ea539c3ecc244c930b3
dir="${1:?usage: get-flutter.sh <dir>}"
git clone -q -c advice.detachedHead=false --depth 1 --branch "$version" https://github.com/flutter/flutter "$dir"
[ "$(git -C "$dir" rev-parse HEAD)" = "$commit" ] || { echo "Flutter $version is not the expected commit" >&2; exit 1; }
"$dir/bin/flutter" config --no-analytics > /dev/null
