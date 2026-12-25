// SPDX-License-Identifier: GPL-3.0-only
#include "hl_reasm.h"
#include "hl_crypto.h"
#include <new>

namespace hl
{
static constexpr int kAllSlots = (int)(Reassembler::kSlots + Reassembler::kKeySlots);

Reassembler::Reassembler() {}
Reassembler::~Reassembler()
{
    for (int i = 0; i < kAllSlots; i++)
        release(i);
}

size_t Reassembler::partsHeld(const Slot &s)
{
    size_t n = 0;
    for (uint8_t i = 0; i < s.h.parts; i++)
        n += s.count[i] != 0;
    return n;
}

void Reassembler::release(int slot)
{
    if (slot < 0 || slot >= kAllSlots)
        return;
    Slot &s = slots_[slot];
    for (Chunk *&c : s.chunks)
        delete c;
    s = Slot();
}

void Reassembler::failed(int slot)
{
    if (slot >= 0 && slot < kAllSlots)
        slots_[slot].failed = true;
}

void Reassembler::expire(uint32_t now_s)
{
    for (int i = 0; i < kAllSlots; i++)
        if (slots_[i].used && now_s - slots_[i].touched > (slots_[i].h.type == kKeys ? kKeysTimeoutS : kTimeoutS))
            release(i);
}

size_t Reassembler::active() const
{
    size_t n = 0;
    for (auto &s : slots_)
        n += s.used;
    return n;
}

size_t Reassembler::chunksHeld(bool keys) const
{
    size_t n = 0;
    for (int i = keys ? (int)kSlots : 0; i < (keys ? kAllSlots : (int)kSlots); i++)
        for (uint8_t c : slots_[i].count)
            n += c;
    return n;
}

// All slots are taken: which message makes room for a new one? One that is complete and still does not
// verify goes first. Then, for the frequent messages, the one that has been quiet for longest. For
// bulletins it is the one with the fewest parts, so that single forged packets push out each other and
// not a bulletin in progress; between equals chance decides, which a sender cannot aim at.
int Reassembler::slotToFree(int first, int last) const
{
    int pick = first;
    uint32_t equals = 1;
    for (int i = first + 1; i <= last; i++) {
        const Slot &a = slots_[i], &b = slots_[pick];
        const size_t pa = partsHeld(a), pb = partsHeld(b);
        bool take = a.failed;
        if (a.failed == b.failed) {
            if (a.h.type != kKeys)
                take = a.touched < b.touched;
            else if (pa != pb)
                take = pa < pb;
            else {
                uint8_t r[4];
                equals++;
                if (randomBytes(r, sizeof(r)) && rd32(r) % equals == 0)
                    pick = i;
                continue;
            }
        }
        if (take) {
            pick = i;
            equals = 1;
        }
    }
    return pick;
}

Reassembler::Add Reassembler::add(const Header &h, Bytes chunk, uint32_t now_s, int &slot)
{
    slot = -1;
    if (h.type != kAlert && h.type != kFaq && h.type != kCancel && h.type != kKeys)
        return Add::Rejected;
    if (h.parts == 0 || h.parts > maxPartsFor(h.type) || h.part >= h.parts || chunk.size == 0 || chunk.size > kMaxChunk)
        return Add::Rejected;
    // Every part but the last is full. This removes any freedom in how a message is split.
    if (h.part + 1 < h.parts && chunk.size != kMaxChunk)
        return Add::Rejected;
    expire(now_s);

    const bool isKeys = h.type == kKeys;
    const int first = isKeys ? (int)kSlots : 0, last = isKeys ? kAllSlots - 1 : (int)kSlots - 1;
    int found = -1, freeSlot = -1;
    for (int i = first; i <= last; i++) {
        Slot &s = slots_[i];
        if (!s.used) {
            if (freeSlot < 0)
                freeSlot = i;
            continue;
        }
        if (s.h.type == h.type && s.h.msg_id == h.msg_id && s.h.key_id == h.key_id && s.h.epoch == h.epoch && s.h.parts == h.parts) {
            found = i;
            break;
        }
    }
    if (found < 0) {
        found = freeSlot >= 0 ? freeSlot : slotToFree(first, last);
        release(found);
        Slot &s = slots_[found];
        s.used = true;
        s.alts = (uint8_t)(!isKeys && h.parts <= kShortParts ? kAlternativesShort : kAlternatives);
        s.h = h;
        s.h.part = 0;
    }
    Slot &s = slots_[found];
    s.touched = now_s;
    Chunk **row = s.chunks + (size_t)h.part * s.alts;
    uint8_t &count = s.count[h.part];
    uint8_t at = 0; // where the chunk is, or where it is put before it moves to the front
    while (at < count && !(row[at]->len == chunk.size && memcmp(row[at]->data, chunk.data, chunk.size) == 0))
        at++;
    if (at < count) {
        if (at == 0)
            return Add::Duplicate; // the newest already: nothing new to try
    } else {
        if (count == s.alts || (isKeys && count && chunksHeld(true) >= kKeyChunks))
            at = (uint8_t)(count - 1); // full, or no memory for a second copy: replace the oldest
        else {
            row[at] = new (std::nothrow) Chunk;
            if (!row[at])
                return Add::Rejected;
            count++;
        }
        row[at]->len = (uint16_t)chunk.size;
        memcpy(row[at]->data, chunk.data, chunk.size);
    }
    Chunk *newest = row[at];
    for (; at > 0; at--)
        row[at] = row[at - 1];
    row[0] = newest;
    s.last_part = h.part;
    s.failed = false;
    slot = found;
    return partsHeld(s) == s.h.parts ? Add::Complete : Add::Stored;
}

size_t Reassembler::tries(int slot) const
{
    const Slot &s = slots_[slot];
    size_t n = 1;
    for (uint8_t i = 0; i < s.h.parts; i++)
        if (i != s.last_part) {
            n *= s.count[i];
            if (n >= kMaxTries)
                return kMaxTries;
        }
    return n;
}

bool Reassembler::assemble(int slot, size_t idx, uint8_t *out, size_t cap, size_t &n) const
{
    const Slot &s = slots_[slot];
    if (!s.used || partsHeld(s) != s.h.parts)
        return false;
    // Candidate 0 takes the newest chunk of every part: whoever wants to spoil a message has to be
    // faster than the authentic packets. The last candidate takes the oldest ones, in case the
    // combinations are too many to try them all.
    const bool allOldest = idx + 1 == kMaxTries;
    n = 0;
    for (uint8_t i = 0; i < s.h.parts; i++) {
        uint8_t age = 0;
        if (i != s.last_part) {
            age = (uint8_t)(allOldest ? s.count[i] - 1 : idx % s.count[i]);
            idx /= s.count[i];
        }
        const Chunk &c = *s.chunks[(size_t)i * s.alts + age];
        if (n + c.len > cap)
            return false;
        memcpy(out + n, c.data, c.len);
        n += c.len;
    }
    return true;
}
} // namespace hl
