// Multi-part reassembly that survives forged parts.
// SPDX-License-Identifier: GPL-3.0-only
//
// The signature covers the whole message, so a single part cannot be checked on
// its own. A device on the frequency could therefore send a fake "part 1 of 2"
// with the msg_id of a real alert and spoil the reassembly. To make that harder
// than one packet, a slot keeps several different chunks per part and the caller
// tries the combinations until one verifies (bounded).
//
// KEYS bulletins are large and rare, and the one that revokes a stolen key is the one
// somebody wants to stop. They get their own slots, keep their parts for a day so that a
// repeated broadcast fills the gaps of the first, and give way only to a bulletin that is
// further along. Memory for a chunk is allocated when the chunk arrives.
#pragma once
#include "hl_base.h"

namespace hl
{
class Reassembler
{
  public:
    static constexpr size_t kSlots = 6;             // ALERT, FAQ, CANCEL
    static constexpr size_t kKeySlots = 3;          // KEYS
    static constexpr size_t kAlternatives = 2;      // different chunks kept per part ...
    static constexpr size_t kAlternativesShort = 4; // ... and for a message of at most kShortParts parts
    static constexpr size_t kShortParts = 4;
    // A second copy of a KEYS part is kept only while all bulletins together hold fewer chunks than this.
    // With the first copies of three full bulletins that bounds the memory to 96 chunks (21 KB).
    static constexpr size_t kKeyChunks = 48;
    static constexpr uint32_t kTimeoutS = 900;
    static constexpr uint32_t kKeysTimeoutS = 86400;
    static constexpr size_t kMaxTries = 16;

    Reassembler();
    ~Reassembler();
    Reassembler(const Reassembler &) = delete;
    Reassembler &operator=(const Reassembler &) = delete;

    enum class Add { Stored, Duplicate, Rejected, Complete };
    // Feed one radio packet (header already parsed, `chunk` = bytes after the header).
    // A chunk that is already held becomes the newest of its part. If that changes the order in a message
    // that has all its parts, the result is Complete again: after a clean broadcast candidate 0 is authentic.
    // On Complete, `slot` identifies the message; iterate tries() candidates with assemble().
    Add add(const Header &h, Bytes chunk, uint32_t now_s, int &slot);
    // Number of candidate assemblies that include the chunk stored last (<= kMaxTries).
    size_t tries(int slot) const;
    // Writes candidate `i` to out (capacity kMaxRootMessage is always enough).
    bool assemble(int slot, size_t i, uint8_t *out, size_t cap, size_t &n) const;
    // No candidate verified. The slot stays, because an authentic part may still arrive next to a
    // forged one, but it is the first to go when another message needs the space.
    void failed(int slot);
    void release(int slot); // the message verified (or is permanently useless)
    void expire(uint32_t now_s);
    size_t active() const;
    size_t chunksHeld(bool keys) const; // memory in use, in chunks, for KEYS or for everything else

  private:
    struct Chunk {
        uint16_t len;
        uint8_t data[kMaxChunk];
    };
    static constexpr size_t kMaxChunks = kMaxPartsRoot * kAlternatives; // covers the short messages as well
    static_assert(kMaxChunks >= kMaxParts * kAlternatives && kMaxChunks >= kShortParts * kAlternativesShort, "chunk table too small");
    struct Slot {
        bool used = false;
        bool failed = false;
        Header h;            // part unused
        uint32_t touched = 0;
        uint8_t alts = 1;    // alternatives per part
        uint8_t count[kMaxPartsRoot] = {0}; // chunks held for a part
        uint8_t last_part = 0;              // the part that changed last; its newest chunk is in every candidate
        Chunk *chunks[kMaxChunks] = {nullptr}; // [part * alts + age], age 0 = newest
    };
    Slot slots_[kSlots + kKeySlots]; // the last kKeySlots are reserved for KEYS
    static size_t partsHeld(const Slot &s);
    int slotToFree(int first, int last) const;
};
} // namespace hl
