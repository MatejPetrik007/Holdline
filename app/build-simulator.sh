#!/usr/bin/env bash
# Compiles the unit simulator that the tests of both apps talk to: build/core/hl_unit_sim
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
firmware/household/fetch-deps.sh build/deps
cmake -S firmware/household/core -B build/core -DHL_DEPS="$PWD/build/deps" -DHL_SANITIZE=OFF
cmake --build build/core --target hl_unit_sim -j 4
