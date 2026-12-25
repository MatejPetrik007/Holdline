#!/usr/bin/env bash
# Goes through the app in the iOS simulator with the demo unit and leaves pictures in app/flutter/build/pictures.
# Used by CI; needs a Mac with Flutter and Xcode.
# SPDX-License-Identifier: GPL-3.0-only
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
# The first iPhone of the newest iOS.
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; print(next(d["udid"] for r, l in sorted(json.load(sys.stdin)["devices"].items(), reverse=True) if "iOS" in r for d in l if d["name"].startswith("iPhone")))')
xcrun simctl boot "$device" 2> /dev/null || true # it may be running already
xcrun simctl bootstatus "$device" > /dev/null
flutter build ios --simulator --debug --target=integration_test/app_test.dart
xcrun simctl install "$device" build/ios/iphonesimulator/Runner.app
# On a port of our choice: left alone, Flutter looks for the port in the simulator's log, often misses it and waits forever.
xcrun simctl launch "$device" cz.holdline.app.flutter --start-paused --vm-service-port=8181 --disable-service-auth-codes --disable-vm-service-publication
for _ in $(seq 120); do if curl -s -o /dev/null http://127.0.0.1:8181/; then break; fi; sleep 1; done
# Prints the log of the whole simulator as well, so only the end of it is shown.
result=0
flutter drive --driver=test_driver/integration_test.dart --use-existing-app=http://127.0.0.1:8181/ -d "$device" > build/simulator.log 2>&1 || result=$?
[ $result = 0 ] || tail -40 build/simulator.log
sed -n '/^All tests/p; /^Failure Details/,/^end of failure/p' build/simulator.log
exit $result
