# household/

The Holdline overlay for upstream `meshtastic/firmware`.

| Path | Contents |
|---|---|
| `UPSTREAM` | Pinned commits: Meshtastic, its Crypto library, mldsa-native, mlkem-native |
| `apply-overlay.sh` | Builds the source tree: upstream checkout + patches + module + keys |
| `build.sh` | `apply-overlay.sh`, then `pio run`, then the image hash |
| `fetch-deps.sh` | The crypto dependencies for the host tests |
| `core/` | Unit engine and host tests (`core/test/`) |
| `unit-test/` | The whole firmware as a program on a computer, and the tests that drive it |
| `module/Holdline/` | Copied to `src/modules/optional/Holdline/`; upstream's optional-module mechanism registers it |
| `patches/0001-holdline-hooks.patch` | The hooks into the router and the modules, all inside `#ifdef HOLDLINE` |
| `patches/0002-holdline-hostile-radio-and-client.patch` | The hooks against hostile packets and connected clients, likewise |
| `patches/0003-holdline-sleep-and-screen.patch` | Sleep in a build without Wi-Fi, no upstream tutorials or logos over an alert, likewise |
| `patch-applets.py` | Replaces each E-Ink board's applet list with the three Holdline screens |
| `platformio/holdline.ini` | Build environments `holdline-<board>` |
| `gen-pinned-keys.mjs`, `keys/` | The public keys compiled into the firmware |

## The hooks

| Upstream function | Hook | Purpose |
|---|---|---|
| `NextHopRouter::perhapsRebroadcast` | `holdlineRelayAllowed` | Relay policy (SPEC 5.3). The copy for the radio stays readable, so that `holdlineSendAllowed` can check it |
| `NextHopRouter::sniffReceived` | (none) | An answer to somebody else's packet, which anybody can forge, does not stop its relay |
| `FloodingRouter::perhapsCancelDupe` | `holdlineMayCancelDupe` | Cancel a rebroadcast after two duplicates |
| `FloodingRouter::shouldFilterReceived` | `holdlineCompareCopy`, `holdlineNotYetRelayed` | Recognise a duplicate by its content, not only by sender and id |
| `Router::send` | `holdlineSendAllowed` | Nothing a user could originate leaves the node, except a question (SPEC 5.2) and the unit's own reports (SPEC 5.9), and nothing is relayed that the unit cannot read (SPEC 5.3). Alerts go to the front of the queue |
| `wouldEncryptWithPKC` | `holdlineIsOwnPort` | Holdline packets stay readable for relays |
| `MeshModule::callModules` | `holdlineDeliverAllowed` | Foreign traffic reaches neither the modules nor the phone; no command that comes by radio erases or re-keys a unit |
| `PhoneAPI` | `holdlineClientRestricted` | A locked unit gives a connected client neither its keys nor its files |
| `PowerFSM_setup`, `setCPUFast` | (none) | A unit without Wi-Fi sleeps too, wakes for a packet as briefly as a router, and runs at 80 MHz |
| `InkHUD::Persistence::loadSettings` | (none) | The list of screens is fixed, and no tutorial covers an alert |
| `LogoApplet::onShutdown`, `onReboot` | (none) | The picture that stays without power is the unit's own |
| `NimbleBluetooth` | `holdlineFastLink` | A fast connection while a phone sends an update |

One more change lets `bin/platformio-custom.py` take the build time from `SOURCE_DATE_EPOCH`.

Two functions replace weak symbols that need no patch: `earlyInitVariant` of Meshtastic (`HoldlinePower.cpp`: look at the battery before a full start) and `verifyRollbackLater` of the Arduino core (`HoldlineUpdate.cpp`: a new firmware is on trial for a minute).

## A private build on top of this one

Two functions are weak symbols, so a private build replaces them by defining them:

| Function | In the public firmware |
|---|---|
| `holdlineGatewayMayOriginate` | `false`: a unit never originates ALERT, FAQ, CANCEL, KEYS or RECEIPT |
| `holdlineRestrictsClients` | `true`: once locked, a unit gives a connected client neither its keys nor its files |

A build that replaces the first one is a crisis-centre radio. There, `holdlineRestrictsClients` returns `false` by itself, and the console reaches its own radio as before. Replace it too to lock that radio like a household unit. What the software behind it has to do with reports and receipts is in [`../protocol/CRISIS-CENTRE.md`](../protocol/CRISIS-CENTRE.md).

## Moving to a new upstream release

1. Change the pins in `UPSTREAM`.
2. Run `apply-overlay.sh`. If a patch no longer applies, redo the hunks by hand in a checkout and regenerate the patch with `git diff`.
3. Re-check every upstream name the module uses (`module/Holdline/*.cpp`); the files say which tag they were written against.
4. Run the host tests, the tests of the whole unit (`unit-test/`) and the CI build of all boards before tagging. The host tests alone are not enough: with 2.8.4 everything compiled and passed them while no unit relayed anything.
