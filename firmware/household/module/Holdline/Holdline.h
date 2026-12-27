// Holdline module for Meshtastic: entry point and the hooks the patch set calls.
// SPDX-License-Identifier: GPL-3.0-only
//
// Dropped into src/modules/optional/Holdline/ by firmware/household/apply-overlay.sh.
// bin/optional-modules.py finds this header and makes Modules.cpp call setupHoldline().
#pragma once
#include "mesh/MeshTypes.h"
#include "mesh/generated/meshtastic/mesh.pb.h"

void setupHoldline();

// ---- hooks called from the patched upstream code (firmware/household/patches)

// NextHopRouter::perhapsRebroadcast: may this received packet be rebroadcast? (SPEC 5.3)
bool holdlineRelayAllowed(const meshtastic_MeshPacket *p);
// FloodingRouter::perhapsCancelDupe: a duplicate was heard; may the pending rebroadcast be dropped?
bool holdlineMayCancelDupe(const meshtastic_MeshPacket *p);
// FloodingRouter::shouldFilterReceived, for every broadcast heard. Upstream tells packets apart by sender and
// id; this compares what they contain.
enum class HoldlineCopy {
    Same,      // the first copy, or one like it: upstream's duplicate handling applies
    New,       // heard before, but with other content: process it like a new packet
    Contested, // known content, while other content was heard under the same sender and id: such a copy
               // must neither cancel nor replace what is waiting to be relayed
    Surplus,   // one content too many under the same sender and id: drop it
};
HoldlineCopy holdlineCompareCopy(const meshtastic_MeshPacket *p);
// Same place: true while this unit has not relayed this content yet. A copy with more hops left is then
// relayed although one with fewer came first.
bool holdlineNotYetRelayed(const meshtastic_MeshPacket *p);
// Router::send: may this packet go on the air? Blocks everything a user could originate
// except a question to the authority (SPEC 5.2), and foreign packets that upstream would
// relay without being able to read them (SPEC 5.3).
bool holdlineSendAllowed(meshtastic_MeshPacket *p);
// MeshModule::callModules: may modules (and through them the phone) see this packet?
bool holdlineDeliverAllowed(const meshtastic_MeshPacket &mp, RxSource src);
// Router.cpp wouldEncryptWithPKC: Holdline packets are never PKI-wrapped, so that relays
// can read the header. Questions carry their own AES-256-GCM layer (SPEC 7.3).
bool holdlineIsOwnPort(const meshtastic_MeshPacket *p);

// PhoneAPI: does the connected client (USB or paired phone) get neither keys nor files? True in a household
// unit once it is locked.
bool holdlineClientRestricted();
// Weak. True in a household unit; false in a build that replaces holdlineGatewayMayOriginate() below, so that
// the console of the crisis centre reaches its own radio as before. Replace it to decide otherwise.
bool holdlineRestrictsClients();

// Defined by the patch in NimbleBluetooth.cpp: ask a connected phone for a fast connection, or for the usual one.
// An update is thousands of small packets.
void holdlineFastLink(bool fast);

// Authority gateway (crisis-centre radio). The public firmware defines this weak and
// returning false; the authority's private build overrides it. A unit therefore has no
// code path that lets it originate ALERT, FAQ, CANCEL or KEYS.
bool holdlineGatewayMayOriginate(const meshtastic_MeshPacket *p);
