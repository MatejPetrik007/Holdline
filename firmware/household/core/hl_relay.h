// Relay policy (SPEC 5.3): what a unit rebroadcasts, decided without verifying.
// SPDX-License-Identifier: GPL-3.0-only
//
// A unit relays only (1) authority packets (ALERT, FAQ, KEYS, CANCEL, RECEIPT) sent as a
// broadcast on the Holdline port and (2) QUESTION and STATUS packets addressed to an
// authority node. Signatures need the whole message, so relaying cannot wait for
// them: the decision uses the header, the addressing and rate limits. A forged
// alert may be relayed; it is never displayed.
//
// The limits alone would let somebody who repeats recorded packets use up the budget just
// before a real alert. So the alerts this unit has verified itself have a budget of their own
// (VerifiedRelay, Unit::mayRelay).
#pragma once
#include "hl_trust.h"

namespace hl
{
// Token bucket in whole tokens; time in seconds.
struct Bucket {
    uint16_t burst, tokens;
    uint16_t refill_s; // one token per refill_s
    uint32_t last = 0;
    Bucket(uint16_t b, uint16_t r) : burst(b), tokens(b), refill_s(r) {}
    bool take(uint32_t now);
};

// Counter-based suppression of rebroadcasts (Ni et al., "The broadcast storm problem in a
// mobile ad hoc network", 1999): cancel only after `threshold` duplicates were heard.
class DupeCounter
{
  public:
    static constexpr size_t kEntries = 24;
    // Call for every duplicate of (from, packet_id) heard while a rebroadcast of it is pending.
    // True when the pending rebroadcast should now be cancelled.
    bool heard(uint32_t from, uint32_t packet_id, uint8_t threshold = kCancelAfterDupes);

  private:
    struct Entry {
        uint32_t from = 0, id = 0;
        uint8_t count = 0;
    } entries_[kEntries];
    size_t next_ = 0;
};

// The parts of the alerts and cancellations this unit verified last. Exactly these bytes may be
// relayed when the other limits are used up, a few times each. The budget of their own is for the
// holder of a stolen key, whose alerts verify too.
class VerifiedRelay
{
  public:
    static constexpr size_t kMessages = 4;
    static constexpr uint8_t kRelaysPerPart = 4;
    // `message` is the whole message that verified; `h` its header.
    void add(const Header &h, Bytes message);
    // True when `payload` is a part of such a message and has relays left; takes one.
    bool take(Bytes payload, uint32_t now_s);

  private:
    Bucket budget_{24, 60}; // burst 24, then 60 packets per hour
    struct Entry {
        Header h;
        uint8_t left[kMaxParts] = {0};
        uint8_t digest[kMaxParts][8];
    } entries_[kMessages];
    size_t next_ = 0;
};

class RelayPolicy
{
  public:
    static constexpr size_t kSources = 32;
    explicit RelayPolicy(const TrustStore &trust) : trust_(trust) {}

    enum class Decision { Drop, Relay };
    // `payload` is the decoded Meshtastic payload of a packet on kPortNum that is neither
    // from us nor addressed to us. Anything on another port must be dropped by the caller.
    Decision decide(Bytes payload, uint32_t from, uint32_t to, bool to_broadcast, uint32_t now_s);

    // Classification only (no rate limiting, no state): is this packet of a relayable kind?
    bool permitted(Bytes payload, uint32_t to, bool to_broadcast) const;

    uint32_t droppedByRate() const { return dropped_rate_; }

  private:
    const TrustStore &trust_;
    // Burst 40, then 120 packets per hour, for each kind on its own: a repeated key bulletin
    // (17 packets and more) or a flood of FAQ entries leaves the budget for alerts alone.
    Bucket alerts_{40, 30}, faq_{40, 30}, keys_{40, 30};
    Bucket questions_{20, 60}; // burst 20, then 60 packets per hour, all sources together
    Bucket reports_{60, 10};   // burst 60, then 360 per hour; the air time is the limit that counts (Unit::mayRelay)
    Bucket receipts_{20, 30};  // burst 20, then 120 per hour; one packet confirms up to 54 messages
    struct Source {
        uint32_t node = 0;
        uint32_t times[kRelayQuestionsPerSourcePerHour] = {0};
    } sources_[kSources];
    struct Reporter { // counts whole hours: against a unit that has gone wrong, not against an attacker
        uint32_t node = 0, since = 0;
        uint8_t count = 0;
    } reporters_[kSources];
    size_t reporters_next_ = 0;
    uint32_t dropped_rate_ = 0;
    bool sourceAllows(uint32_t from, uint32_t now_s);
    bool reporterAllows(uint32_t from, uint32_t now_s);
};
} // namespace hl
