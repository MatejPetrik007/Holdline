// Holdline module: the adapter between Meshtastic and the unit engine (core/hl_unit.h).
// SPDX-License-Identifier: GPL-3.0-only
//
// Everything that decides something lives in core/ and is tested on a host. This file
// only moves packets, applies the locked configuration and serves the local link.
// Upstream names used here were checked against the tag in firmware/household/UPSTREAM;
// NOT YET TESTED ON HARDWARE.
#include "HoldlineModule.h"
#include "HoldlineApplets.h"
#include "HoldlinePinnedKeys.h"
#include "FloodingRouter.h"
#include "MeshService.h"
#include "NodeDB.h"
#include "Router.h"
#include "airtime.h"
#include "configuration.h"
#include "core/hl_sha512.h"
#include "main.h"
#include "mesh/Channels.h"
#include "mesh/generated/meshtastic/admin.pb.h"
#include "mesh/mesh-pb-constants.h"
#include "sleep.h"
#include <new>

HoldlineModule *holdlineModule = nullptr;

namespace
{
const meshtastic_PortNum kPort = (meshtastic_PortNum)hl::kPortNum;
constexpr uint8_t kHopLimit = 3; // SPEC 5.3: standard hop-limit handling; the authority's default

inline hl::Bytes payloadOf(const meshtastic_MeshPacket &p) { return hl::Bytes(p.decoded.payload.bytes, p.decoded.payload.size); }
inline bool isDecoded(const meshtastic_MeshPacket *p) { return p->which_payload_variant == meshtastic_MeshPacket_decoded_tag; }

// Of what waits in the send queue together, alerts go first and reports last. When the queue is full, they give way.
meshtastic_MeshPacket_Priority priorityOf(const meshtastic_MeshPacket &p)
{
    switch (p.decoded.payload.size > 1 ? p.decoded.payload.bytes[1] : 0) {
    case hl::kAlert:
    case hl::kCancel:
        return meshtastic_MeshPacket_Priority_ALERT;
    case hl::kQuestion:
        return meshtastic_MeshPacket_Priority_HIGH;
    case hl::kStatus:
    case hl::kReceipt:
        return meshtastic_MeshPacket_Priority_BACKGROUND;
    default:
        return meshtastic_MeshPacket_Priority_DEFAULT;
    }
}

// ---- what was heard on the air and what this unit did with it
//
// Upstream recognises a packet by its sender and id alone. Neither proves anything: whoever hears a packet
// can send it again, as often as he likes, with some bits changed (the channel cipher, AES-CTR, does not
// notice) or with other hop counts. So this unit also remembers what the packets contained.
constexpr uint8_t kMaxCopies = 4;          // different contents accepted under one sender and id
constexpr uint8_t kMaxRelaysPerCopy = 2;   // a repeated packet is not relayed more often than this
struct Heard {
    uint32_t from = 0, id = 0;
    uint8_t copies = 0;  // contents so far; 0 = unused entry
    uint8_t current = 0; // the one being processed (receiving is single-threaded)
    uint8_t relayed[kMaxCopies] = {0};
    uint8_t digest[kMaxCopies][8];
} heard[48];
size_t heardNext = 0;

Heard *findHeard(uint32_t from, uint32_t id)
{
    for (Heard &h : heard)
        if (h.copies && h.from == from && h.id == id)
            return &h;
    return nullptr;
}

// Parts of an alert or cancellation that the rate limits held back. When the whole message has verified,
// they are relayed after all, so that a flood of forged or repeated packets cannot stop a real alert.
struct HeldBack {
    meshtastic_MeshPacket *p = nullptr;
    uint32_t since = 0;
    uint8_t copy = 0;
} heldBack[8];
size_t heldBackNext = 0;
constexpr uint32_t kHeldBackS = 900; // as long as the engine waits for the missing parts

void dropHeldBack(HeldBack &slot)
{
    if (slot.p)
        packetPool.release(slot.p);
    slot.p = nullptr;
}

void holdBack(const meshtastic_MeshPacket *p)
{
    hl::Header h;
    if (!isBroadcast(p->to) || !hl::parseHeader(payloadOf(*p), h) || (h.type != hl::kAlert && h.type != hl::kCancel) || h.parts < 2)
        return; // a single packet is verified before it is relayed: nothing to wait for
    if (p->hop_limit == 0 || config.device.role == meshtastic_Config_DeviceConfig_Role_CLIENT_MUTE ||
        config.device.rebroadcast_mode == meshtastic_Config_DeviceConfig_RebroadcastMode_NONE)
        return; // upstream would not relay it either
    const Heard *seen = findHeard(getFrom(p), p->id);
    for (const HeldBack &s : heldBack)
        if (s.p && s.p->from == p->from && s.p->id == p->id && s.copy == (seen ? seen->current : 0))
            return; // heard again
    HeldBack &slot = heldBack[heldBackNext];
    heldBackNext = (heldBackNext + 1) % (sizeof(heldBack) / sizeof(heldBack[0]));
    dropHeldBack(slot);
    slot.p = packetPool.allocCopy(*p, 0);
    slot.since = holdline::platform().uptimeSeconds();
    slot.copy = seen ? seen->current : 0;
}

// `msg_id` was verified a moment ago. The unit engine lets exactly its authentic parts pass.
void relayHeldBack(uint32_t msg_id)
{
    for (HeldBack &slot : heldBack) {
        hl::Header h;
        if (!slot.p || !hl::parseHeader(payloadOf(*slot.p), h) || h.msg_id != msg_id)
            continue;
        meshtastic_MeshPacket *p = slot.p;
        slot.p = nullptr;
        Heard *seen = findHeard(getFrom(p), p->id);
        if ((seen && seen->relayed[slot.copy] >= kMaxRelaysPerCopy) ||
            !holdlineModule->unit().mayRelay(payloadOf(*p), getFrom(p), p->to, true, 100)) {
            packetPool.release(p);
            continue;
        }
        if (seen)
            seen->relayed[slot.copy]++;
        p->hop_limit--;
        // As NextHopRouter::perhapsRebroadcast sends a relay. ReliableRouter::send would repeat it until acknowledged.
        if (static_cast<FloodingRouter *>(router)->FloodingRouter::send(p) == ERRNO_SHOULD_RELEASE)
            packetPool.release(p);
    }
}

// Remote administration by radio is one key for every unit. It may do everything except erase a unit, replace
// its keys or make it load firmware past the publisher's signatures. New keys come in a bundle, by cable.
bool erasesOrRekeys(const meshtastic_MeshPacket &mp)
{
    static meshtastic_AdminMessage m; // about 500 bytes; modules run one at a time
    memset(&m, 0, sizeof(m));
    if (!pb_decode_from_bytes(mp.decoded.payload.bytes, mp.decoded.payload.size, &meshtastic_AdminMessage_msg, &m))
        return true;
    switch (m.which_payload_variant) {
    case meshtastic_AdminMessage_factory_reset_device_tag:
    case meshtastic_AdminMessage_factory_reset_config_tag:
    case meshtastic_AdminMessage_nodedb_reset_tag:
    case meshtastic_AdminMessage_delete_file_request_tag:
    case meshtastic_AdminMessage_restore_preferences_tag:
    case meshtastic_AdminMessage_remove_backup_preferences_tag:
    case meshtastic_AdminMessage_set_channel_tag:
    case meshtastic_AdminMessage_set_ham_mode_tag: // switches the encryption off
    case meshtastic_AdminMessage_enter_dfu_mode_request_tag:
    case meshtastic_AdminMessage_reboot_ota_seconds_tag:
    case meshtastic_AdminMessage_ota_request_tag:
        return true;
    case meshtastic_AdminMessage_set_config_tag:
        return m.set_config.which_payload_variant == meshtastic_Config_security_tag;
    default:
        return false;
    }
}
} // namespace

void setupHoldline()
{
    if (!holdlineModule)
        holdlineModule = new HoldlineModule();
}

// ------------------------------------------------------------------ hooks
// What holdlineGatewayMayOriginate() is unless the authority's private build replaces it at link time.
extern "C" bool holdlineHouseholdMayOriginate(const meshtastic_MeshPacket *) { return false; }
__attribute__((weak, alias("holdlineHouseholdMayOriginate"))) bool holdlineGatewayMayOriginate(const meshtastic_MeshPacket *);

__attribute__((weak)) bool holdlineRestrictsClients()
{
    // volatile: which function it is has been decided by the linker, so the compiler must not guess
    bool (*volatile linked)(const meshtastic_MeshPacket *) = holdlineGatewayMayOriginate;
    return linked == holdlineHouseholdMayOriginate;
}

bool holdlineClientRestricted() { return holdlineModule && holdlineModule->unit().provisioned() && holdlineRestrictsClients(); }

bool holdlineIsOwnPort(const meshtastic_MeshPacket *p) { return isDecoded(p) && p->decoded.portnum == kPort; }

bool holdlineRelayAllowed(const meshtastic_MeshPacket *p)
{
    if (!holdlineModule || !holdlineIsOwnPort(p))
        return false; // SPEC 5.3: everything else is dropped without rebroadcast
    Heard *h = findHeard(getFrom(p), p->id);
    if (h && h->relayed[h->current] >= kMaxRelaysPerCopy)
        return false; // before it costs a token of the rate limits
    const float used = airTime ? airTime->utilizationTXPercent() * 100 / getEffectiveDutyCycle() : 0;
    if (!holdlineModule->unit().mayRelay(payloadOf(*p), getFrom(p), p->to, isBroadcast(p->to), used < 100 ? (uint8_t)used : 100)) {
        holdBack(p);
        return false;
    }
    if (h)
        h->relayed[h->current]++;
    return true;
}

HoldlineCopy holdlineCompareCopy(const meshtastic_MeshPacket *p)
{
    if (p->which_payload_variant != meshtastic_MeshPacket_encrypted_tag || p->id == 0 || isFromUs(p))
        return HoldlineCopy::Same; // upstream knows what this node has sent itself
    uint8_t digest[hl::kHashLen];
    hl::sha512(hl::Bytes(p->encrypted.bytes, p->encrypted.size), digest);
    Heard *h = findHeard(getFrom(p), p->id);
    if (!h) { // the first copy: upstream's own history decides
        h = &heard[heardNext];
        heardNext = (heardNext + 1) % (sizeof(heard) / sizeof(heard[0]));
        *h = Heard();
        h->from = getFrom(p);
        h->id = p->id;
        h->copies = 1;
        memcpy(h->digest[0], digest, 8);
        return HoldlineCopy::Same;
    }
    for (uint8_t i = 0; i < h->copies; i++)
        if (memcmp(h->digest[i], digest, 8) == 0) {
            h->current = i;
            return h->copies == 1 ? HoldlineCopy::Same : HoldlineCopy::Contested;
        }
    if (h->copies == kMaxCopies)
        return HoldlineCopy::Surplus;
    h->current = h->copies++;
    memcpy(h->digest[h->current], digest, 8);
    return HoldlineCopy::New;
}

bool holdlineNotYetRelayed(const meshtastic_MeshPacket *p)
{
    const Heard *h = findHeard(getFrom(p), p->id);
    return h && h->relayed[h->current] == 0;
}

bool holdlineMayCancelDupe(const meshtastic_MeshPacket *p)
{
    // Only Holdline packets are ever queued for relay, so no port check is needed here
    // (and none is possible: duplicates are filtered before they are decrypted).
    return !holdlineModule || holdlineModule->unit().mayCancelRebroadcast(getFrom(p), p->id);
}

bool holdlineSendAllowed(meshtastic_MeshPacket *p)
{
    if (holdlineIsOwnPort(p))
        p->priority = priorityOf(*p);
    if (!isFromUs(p))
        return holdlineIsOwnPort(p); // a relay: only what holdlineRelayAllowed() could read and has let pass
    if (!holdlineModule || !isDecoded(p))
        return false;
    const hl::TrustStore &trust = holdlineModule->unit().trust();
    switch ((int)p->decoded.portnum) {
    case hl::kPortNum: {
        if (holdlineGatewayMayOriginate(p))
            return true;
        // The two things a unit may originate: its own encrypted question or report, to a crisis-centre radio.
        hl::Header h;
        return holdlineModule->sendingOwn() && hl::parseHeader(payloadOf(*p), h) && (h.type == hl::kQuestion || h.type == hl::kStatus) &&
               !isBroadcast(p->to) && trust.isAuthorityNode(p->to);
    }
    case meshtastic_PortNum_ADMIN_APP:
    case meshtastic_PortNum_ROUTING_APP:
        // Replies and acknowledgements to the authority's remote administration.
        return trust.isAuthorityNode(p->to);
    case meshtastic_PortNum_TEXT_MESSAGE_APP:
        // A text the paired phone addresses to the authority becomes a question. Text to
        // anybody else is user-to-user messaging and stops here.
        if (!isBroadcast(p->to) && trust.isAuthorityNode(p->to) && p->decoded.payload.size > 0) {
            char text[hl::kQuestionTextMax + 1];
            size_t n = p->decoded.payload.size > hl::kQuestionTextMax ? hl::kQuestionTextMax : p->decoded.payload.size;
            memcpy(text, p->decoded.payload.bytes, n);
            text[n] = 0;
            uint32_t wait = 0;
            hl::Result r = holdlineModule->ask(text, 0, wait);
            meshtastic_ClientNotification *cn = clientNotificationPool.allocZeroed();
            if (cn) {
                cn->level = r == hl::Result::Ok ? meshtastic_LogRecord_Level_INFO : meshtastic_LogRecord_Level_WARNING;
                const char *lang = holdlineModule->unit().language();
                if (r == hl::Result::Ok)
                    snprintf(cn->message, sizeof(cn->message), "%s", hl::uiText(hl::Ui::QuestionWaiting, lang));
                else if (r == hl::Result::RateLimited)
                    snprintf(cn->message, sizeof(cn->message), hl::uiText(hl::Ui::QuestionTooSoon, lang), (unsigned)((wait + 59) / 60));
                else
                    snprintf(cn->message, sizeof(cn->message), "Holdline: %s", hl::resultName(r));
                service->sendClientNotification(cn);
            }
        }
        return false;
    default:
        return false; // position, telemetry, node info, waypoints, range test, ...
    }
}

bool holdlineDeliverAllowed(const meshtastic_MeshPacket &mp, RxSource src)
{
    if (holdlineModule)
        holdlineModule->noteSrc(src);
    if (!isDecoded(&mp))
        return false;
    switch ((int)mp.decoded.portnum) {
    case hl::kPortNum:
    case meshtastic_PortNum_ROUTING_APP: // acknowledgements and errors for our own packets
        return true;
    case meshtastic_PortNum_ADMIN_APP: // AdminModule enforces is_managed and the admin key
        return src != RX_SRC_RADIO || !erasesOrRekeys(mp);
    default:
        return false; // SPEC 5.2: foreign text and everything else is neither shown nor passed to the phone
    }
}

// ------------------------------------------------------------------ module
HoldlineModule::HoldlineModule() : SinglePortModule("holdline", kPort), concurrency::OSThread("Holdline")
{
    unit_ = new hl::Unit(holdline::storage(), holdline::platform(), *this);
    unit_->begin(holdline_pinned::kRoots, holdline_pinned::kRootCount);
    link_ = new hl::LocalLink(*unit_, *this);
    LOG_INFO("Holdline %s on %s: %s, unit %08x, %u root(s), %u operational key(s)%s", HOLDLINE_VERSION, HOLDLINE_BOARD,
             unit_->provisioned() ? "provisioned" : "NOT PROVISIONED", (unsigned)unit_->unitId(), (unsigned)unit_->trust().rootCount(),
             (unsigned)unit_->trust().keyCount(), holdline_pinned::kDevKeys ? " [DEVELOPMENT KEYS - NOT FOR DEPLOYMENT]" : "");
    startClean(); // a unit that an earlier firmware has locked
    applyLockedConfig();
    holdline::addonsBegin();
    sleepObserver_.observe(&preflightSleep);
    setIntervalFromNow(2000);
}

// Locking a unit stops everybody from changing its settings, so what was set before would stay for good: a radio
// frequency, a list of ignored senders, pairing without a code, phones that are already paired. A unit starts from
// the defaults instead, once. The node's own key and everything under /hl stay.
void HoldlineModule::startClean()
{
    static const char *const kDone = "clean";
    uint8_t b[1];
    size_t n = 0;
    if (!unit_->provisioned() || !holdlineRestrictsClients() || holdline::storage().read(kDone, b, sizeof(b), n))
        return;
    LOG_INFO("Holdline: first start of a locked unit, back to the default settings");
    nodeDB->factoryReset(false);
    config.lora.region = meshtastic_Config_LoRaConfig_RegionCode_EU_868; // upstream makes no key for a node without a region
    nodeDB->generateCryptoKeyPair();                                     // from the kept key: the node's number stays the same
    holdline::forgetPairedPhones();
    b[0] = 1;
    holdline::storage().write(kDone, hl::Bytes(b, sizeof(b)));
}

// SPEC 5.1: region, channel and modem preset come from provisioning; the device is managed;
// position and Meshtastic's telemetry are off; Wi-Fi is off. Runs before the radio is initialised.
void HoldlineModule::applyLockedConfig()
{
    bool changed = false, channelsChanged = false;
#define HL_SET(field, value)                                                                                                     \
    do {                                                                                                                         \
        if ((field) != (value)) {                                                                                                \
            (field) = (value);                                                                                                   \
            changed = true;                                                                                                      \
        }                                                                                                                        \
    } while (0)
    HL_SET(config.lora.region, meshtastic_Config_LoRaConfig_RegionCode_EU_868);
    HL_SET(config.lora.use_preset, true);
    HL_SET(config.lora.hop_limit, (uint32_t)kHopLimit);
    HL_SET(config.lora.override_duty_cycle, false);
    HL_SET(config.lora.ignore_mqtt, true);
    HL_SET(config.lora.config_ok_to_mqtt, false);
    HL_SET(config.lora.transparent_mode, false); // a bare modem: the unit would neither show nor relay anything
    HL_SET(config.position.gps_mode, meshtastic_Config_PositionConfig_GpsMode_NOT_PRESENT);
    HL_SET(config.position.position_broadcast_smart_enabled, false);
    HL_SET(config.position.fixed_position, false);
    HL_SET(config.position.position_broadcast_secs, (uint32_t)INT32_MAX);
    HL_SET(config.network.wifi_enabled, false);
    HL_SET(config.network.eth_enabled, false);
    HL_SET(config.device.rebroadcast_mode, meshtastic_Config_DeviceConfig_RebroadcastMode_ALL);
    HL_SET(config.device.node_info_broadcast_secs, (uint32_t)INT32_MAX);
    HL_SET(config.security.debug_log_api_enabled, false);
    HL_SET(config.security.admin_channel_enabled, false);
    if (holdlineRestrictsClients()) { // the crisis centre looks after its own radios
        // A phone pairs with the code on the unit's screen, never without a code or with a fixed one.
        HL_SET(config.bluetooth.enabled, true);
        HL_SET(config.bluetooth.mode, meshtastic_Config_BluetoothConfig_PairingMode_RANDOM_PIN);
        // SPEC 5.7: a unit sleeps, and the radio or the button wakes it. After a press it stays awake for the first
        // two of these together, and a phone can connect; then for the second one after the phone's last word.
        // A unit that is still being set up over the cable does not sleep.
        HL_SET(config.power.is_power_saving, unit_->provisioned());
        HL_SET(config.display.screen_on_secs, 60u);
        HL_SET(config.power.wait_bluetooth_secs, 60u);
        HL_SET(config.power.min_wake_secs, 10u); // after a packet
        HL_SET(config.power.ls_secs, 3600u);
        HL_SET(config.power.sds_secs, holdline::kEmptySleepS);
    }
    HL_SET(moduleConfig.telemetry.device_telemetry_enabled, false);
    HL_SET(moduleConfig.telemetry.environment_measurement_enabled, false);
    HL_SET(moduleConfig.telemetry.air_quality_enabled, false);
    HL_SET(moduleConfig.telemetry.power_measurement_enabled, false);
    HL_SET(moduleConfig.telemetry.health_measurement_enabled, false);
    HL_SET(moduleConfig.mqtt.enabled, false);
    HL_SET(moduleConfig.serial.enabled, false);
    HL_SET(moduleConfig.store_forward.enabled, false);
    HL_SET(moduleConfig.range_test.enabled, false);
    HL_SET(moduleConfig.neighbor_info.enabled, false);
    HL_SET(moduleConfig.external_notification.enabled, false); // the add-ons are driven by this module
    HL_SET(moduleConfig.canned_message.enabled, false);

    hl::RadioConfig rc;
    if (unit_->radioConfig(rc)) {
        HL_SET(config.lora.modem_preset, (meshtastic_Config_LoRaConfig_ModemPreset)rc.modem_preset);
        HL_SET(config.lora.tx_enabled, true);
        HL_SET(config.device.role, rc.router ? meshtastic_Config_DeviceConfig_Role_ROUTER : meshtastic_Config_DeviceConfig_Role_CLIENT);
        if (rc.has_admin_key) {
            if (config.security.admin_key_count != 1 || config.security.admin_key[0].size != 32 ||
                memcmp(config.security.admin_key[0].bytes, rc.admin_key, 32) != 0) {
                config.security.admin_key_count = 1;
                config.security.admin_key[0].size = 32;
                memcpy(config.security.admin_key[0].bytes, rc.admin_key, 32);
                changed = true;
            }
        }
        // Managed: local configuration changes are refused once the unit is locked, in a household unit also
        // when the bundle carries no key for remote administration.
        if (rc.has_admin_key || holdlineRestrictsClients())
            HL_SET(config.security.is_managed, unit_->provisioned());
        meshtastic_Channel ch = channels.getByIndex(0);
        if (ch.role != meshtastic_Channel_Role_PRIMARY || strncmp(ch.settings.name, rc.channel_name, sizeof(ch.settings.name)) != 0 ||
            ch.settings.psk.size != 32 || memcmp(ch.settings.psk.bytes, rc.channel_psk, 32) != 0) {
            ch.index = 0;
            ch.has_settings = true;
            ch.role = meshtastic_Channel_Role_PRIMARY;
            memset(ch.settings.name, 0, sizeof(ch.settings.name));
            strncpy(ch.settings.name, rc.channel_name, sizeof(ch.settings.name) - 1);
            ch.settings.psk.size = 32;
            memcpy(ch.settings.psk.bytes, rc.channel_psk, 32);
            ch.settings.uplink_enabled = false;
            ch.settings.downlink_enabled = false;
            channels.setChannel(ch);
            channelsChanged = true;
        }
        for (ChannelIndex i = 1; i < channels.getNumChannels(); i++) {
            meshtastic_Channel other = channels.getByIndex(i);
            if (other.role != meshtastic_Channel_Role_DISABLED) {
                other.role = meshtastic_Channel_Role_DISABLED;
                channels.setChannel(other);
                channelsChanged = true;
            }
        }
    } else {
        // Not provisioned: listen only. Nothing leaves the antenna until a bundle is installed.
        HL_SET(config.lora.tx_enabled, false);
    }
#undef HL_SET
    if (channelsChanged)
        channels.onConfigChanged();
    if (changed || channelsChanged)
        nodeDB->saveToDisk(SEGMENT_CONFIG | SEGMENT_MODULECONFIG | SEGMENT_CHANNELS);
}

ProcessMessage HoldlineModule::handleReceived(const meshtastic_MeshPacket &mp)
{
    hl::Bytes payload = payloadOf(mp);
    if (payload.size && payload.data[0] == hl::kLocalMagic) {
        // Local link frames are accepted from the USB / phone API only, never from the radio.
        if (currentSrc_ == RX_SRC_USER && isToUs(&mp))
            handleLocal(mp);
        return ProcessMessage::STOP;
    }
    if (currentSrc_ == RX_SRC_RADIO && isBroadcast(mp.to)) {
        if (unit_->trust().isAuthorityNode(getFrom(&mp)))
            holdline::noteCentreHeard(getHopsAway(mp), mp.rx_snr, mp.rx_rssi);
        hl::Result r = unit_->onPacket(payload);
        if (r != hl::Result::Incomplete && r != hl::Result::Duplicate)
            LOG_INFO("Holdline rx type %u from %08x: %s", payload.size > 1 ? payload.data[1] : 0, (unsigned)getFrom(&mp), hl::resultName(r));
        hl::Header h;
        if (r == hl::Result::Ok && hl::parseHeader(payload, h) && (h.type == hl::kAlert || h.type == hl::kCancel))
            relayHeldBack(h.msg_id);
    }
    return ProcessMessage::CONTINUE;
}

int32_t HoldlineModule::runOnce()
{
    holdline::addonsPoll();
    uint32_t up = holdline::platform().uptimeSeconds();
    if (rebootPending_ && up >= rebootAt_) {
        rebootPending_ = false;
        rebootAtMsec = millis() + 500; // upstream's deferred reboot
    }
    if (up - lastSend_ >= 5) {
        lastSend_ = up;
        if (!sendPendingQuestion())
            sendReport();
    }
    if (up != lastUi_) {
        lastUi_ = up;
        if (holdlineUiTick(up))
            awakeUntil_ = up + 3; // let the screen start its refresh; light sleep then waits for the end of it
    }
    if (up - lastTick_ >= 60) {
        lastTick_ = up;
        unit_->tick();
        for (HeldBack &slot : heldBack)
            if (slot.p && up - slot.since > kHeldBackS)
                dropHeldBack(slot);
        // The first time a minute after the start: the loop and the screen have worked that long. And the radio?
        holdline::confirmFirmware(error_code != meshtastic_CriticalErrorCode_NO_RADIO);
    }
    return 100;
}

// Asked before every light sleep, and before the unit switches off: that is decided elsewhere. Upstream itself stays
// awake while a phone or a computer talks to the unit, so also during an update.
int HoldlineModule::mayNotSleep(void *deepSleep)
{
    return !deepSleep && (rebootPending_ || holdline::addonsNeedLoop() || holdline::platform().uptimeSeconds() < awakeUntil_);
}

ErrorCode HoldlineModule::sendOwn(hl::Bytes packet, uint32_t to)
{
    meshtastic_MeshPacket *p = allocDataPacket();
    if (!p)
        return ERRNO_UNKNOWN;
    p->to = to;
    p->channel = 0;
    p->want_ack = false; // the crisis centre answers with a RECEIPT; relays drop Meshtastic's acknowledgements
    p->hop_limit = kHopLimit;
    p->decoded.payload.size = (pb_size_t)packet.size;
    memcpy(p->decoded.payload.bytes, packet.data, packet.size);
    sendingOwn_ = true;
    ErrorCode e = service->sendToMesh(p, RX_SRC_LOCAL);
    sendingOwn_ = false;
    return e;
}

// False when no question is due.
bool HoldlineModule::sendPendingQuestion()
{
    if (!unit_->provisioned() || unit_->isRouter())
        return false;
    uint8_t buf[hl::kMaxPayload];
    size_t n = 0;
    uint32_t to = 0, qid = 0;
    if (!unit_->nextOutgoing(buf, n, to, qid))
        return false;
    ErrorCode e = sendOwn(hl::Bytes(buf, n), to);
    if (e == ERRNO_OK) {
        unit_->markSent(qid);
        uiGeneration_++;
        holdlineUiChanged();
    } else
        LOG_WARN("Holdline: question %u not sent yet (error %d)", (unsigned)qid, (int)e);
    return true;
}

// A report to the crisis centre (core/hl_report.h). It gives way to everything else: on a busy channel an alert may
// be on its way, so it waits for a quieter minute.
void HoldlineModule::sendReport()
{
    if (unit_->reportInfo().next_s != 0)
        return;
    uint8_t buf[hl::kMaxPayload];
    size_t n = 0;
    uint32_t to = 0;
    if (airTime && !(airTime->isTxAllowedChannelUtil(true) && airTime->isTxAllowedAirUtil()))
        unit_->postponeReport(60 + random(120));
    else if (unit_->nextReport(buf, n, to)) {
        ErrorCode e = sendOwn(hl::Bytes(buf, n), to);
        if (e == ERRNO_OK) {
            unit_->reportSent();
            LOG_INFO("Holdline: report sent to %08x", (unsigned)to);
        } else {
            unit_->postponeReport(300);
            LOG_WARN("Holdline: report not sent yet (error %d)", (int)e);
        }
    }
}

hl::Result HoldlineModule::ask(const char *text, uint8_t category, uint32_t &waitSeconds)
{
    uint32_t qid = 0;
    hl::Result r = unit_->ask(hl::Str{text, strlen(text)}, category, holdline::batteryPercent(), qid, waitSeconds);
    uiGeneration_++;
    holdlineUiChanged();
    return r;
}

void HoldlineModule::confirmAlert(uint32_t msg_id)
{
    if (!unit_->confirmAlert(msg_id, false))
        return;
    holdline::haptic(2); // the press has been taken
    alertConfirmed();
}

bool HoldlineModule::cycleLanguage()
{
    bool ok = unit_->setLanguage(hl::nextUiLang(unit_->language()));
    languageChanged();
    return ok;
}

// ------------------------------------------------------------------ events from the engine
void HoldlineModule::announceAlert(uint32_t msg_id)
{
    static uint8_t buf[hl::kMaxSealedMessage];
    hl::AlertInfo info;
    hl::Alert a;
    size_t i = 0;
    while (unit_->alertInfo(i, info) && info.msg_id != msg_id) // not always the newest: one can arrive late
        i++;
    if (!unit_->alertAt(i, info, a, buf, sizeof(buf)))
        return;
    holdline::light(info.severity >= hl::kWarning ? 300 : 60); // SPEC 5.4: noticed in the dark, until somebody comes
    hl::Chosen c = hl::chooseText(a, unit_->language());
    // One line for the haptic band, the listening hub and the sign-language screen
    // (hardware/addons/README.md). `tpl` selects the pre-recorded sign-language clip.
    static char line[hl::kMaxMessage + 96];
    snprintf(line, sizeof(line), "HL ALERT id=%08x sev=%u tpl=%u lang=%.*s orig=%u text=%.*s", (unsigned)info.msg_id, info.severity, a.template_code,
             (int)c.lang.size, c.lang.data, c.is_fallback ? 1 : 0, (int)c.text.size, c.text.data);
    holdline::bandSend(line);
    meshtastic_ClientNotification *cn = clientNotificationPool.allocZeroed();
    if (cn) { // the paired phone, if any
        cn->level = info.severity >= hl::kWarning ? meshtastic_LogRecord_Level_WARNING : meshtastic_LogRecord_Level_INFO;
        snprintf(cn->message, sizeof(cn->message), "%.*s", (int)c.text.size, c.text.data);
        service->sendClientNotification(cn);
    }
}

void HoldlineModule::onAlert(uint32_t msg_id)
{
    lastEvent_ = Event::Alert;
    uiGeneration_++;
    holdline::haptic(1);
    announceAlert(msg_id);
    holdlineUiAlert(msg_id);
}

void HoldlineModule::onAlertCancelled(uint32_t msg_id)
{
    lastEvent_ = Event::Cancelled;
    uiGeneration_++;
    char line[48];
    snprintf(line, sizeof(line), "HL CANCEL id=%08x", (unsigned)msg_id);
    holdline::bandSend(line);
    holdlineUiChanged();
}

void HoldlineModule::onFaq(uint32_t faq_id, uint32_t question_id)
{
    lastEvent_ = question_id ? Event::Answered : Event::Faq;
    uiGeneration_++;
    holdline::haptic(0);
    static uint8_t buf[hl::kMaxSealedMessage];
    hl::Faq f;
    for (size_t i = 0; i < unit_->faqCount(); i++)
        if (unit_->faqAt(i, f, buf, sizeof(buf)) && f.faq_id == faq_id) {
            hl::ChosenFaq c = hl::chooseFaq(f, unit_->language());
            static char line[hl::kMaxMessage + 96];
            int n = snprintf(line, sizeof(line), "HL FAQ id=%u own=%u lang=%.*s q=", (unsigned)faq_id, question_id ? 1 : 0, (int)c.lang.size, c.lang.data);
            // The question was written by somebody else: the separator in it must not start an answer.
            for (size_t k = 0; k < c.question.size && n < (int)sizeof(line) - 1; k++)
                line[n++] = c.question.data[k] == '|' ? '/' : c.question.data[k];
            snprintf(line + n, sizeof(line) - n, " | a=%.*s", (int)c.answer.size, c.answer.data);
            holdline::bandSend(line);
            break;
        }
    holdlineUiChanged();
}

void HoldlineModule::onKeysUpdated(uint32_t root_id, uint32_t serial)
{
    LOG_INFO("Holdline: key bulletin of root %u updated to serial %u", (unsigned)root_id, (unsigned)serial);
    uiGeneration_++;
}

void HoldlineModule::onReceipt(uint32_t question_id)
{
    uiGeneration_++;
    if (question_id) {
        holdline::haptic(0);
        char line[32];
        snprintf(line, sizeof(line), "HL ARRIVED question=%u", (unsigned)question_id);
        holdline::bandSend(line);
        meshtastic_ClientNotification *cn = clientNotificationPool.allocZeroed();
        if (cn) {
            cn->level = meshtastic_LogRecord_Level_INFO;
            snprintf(cn->message, sizeof(cn->message), "%s", hl::uiText(hl::Ui::QuestionArrived, unit_->language()));
            service->sendClientNotification(cn);
        }
    }
    holdlineUiChanged();
}

// ------------------------------------------------------------------ local link (core/hl_local.h)
void HoldlineModule::handleLocal(const meshtastic_MeshPacket &mp)
{
    meshtastic_MeshPacket *p = allocDataPacket();
    if (!p)
        return;
    size_t n = link_->handle(payloadOf(mp), p->decoded.payload.bytes);
    if (n == 0) {
        packetPool.release(p);
        return;
    }
    p->from = nodeDB->getNodeNum();
    p->to = nodeDB->getNodeNum();
    p->decoded.payload.size = (pb_size_t)n;
    service->sendToPhone(p);
}

// hl::LocalHost
uint32_t HoldlineModule::nodeNumber() { return nodeDB->getNodeNum(); }
const char *HoldlineModule::version() { return HOLDLINE_VERSION; }
const char *HoldlineModule::board() { return HOLDLINE_BOARD; }
bool HoldlineModule::devKeys() { return holdline_pinned::kDevKeys; }
hl::Version HoldlineModule::firmwareFloor() { return holdline::firmwareFloor(); }
void HoldlineModule::configChanged()
{
    startClean();
    applyLockedConfig();
}
void HoldlineModule::restartSoon()
{
    holdline::confirmFirmware(true); // asked for over the link, so this firmware works: do not go back to the previous one
    rebootPending_ = true;
    rebootAt_ = holdline::platform().uptimeSeconds() + 3;
}
void HoldlineModule::languageChanged()
{
    uiGeneration_++;
    holdlineUiChanged();
}
void HoldlineModule::alertConfirmed()
{
    holdline::light(0); // somebody is there
    uiGeneration_++;
    holdlineUiChanged();
}
hl::Result HoldlineModule::updateBegin(hl::Bytes manifest, hl::Bytes signature) { return holdline::updateBegin(manifest, signature); }
hl::Result HoldlineModule::updateWrite(hl::Bytes chunk) { return holdline::updateWrite(chunk); }
hl::Result HoldlineModule::updateFinish() { return holdline::updateFinish(); }
