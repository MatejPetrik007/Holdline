// SHA-512, HMAC-SHA-512 and HKDF (RFC 5869). Self-contained so that the core
// needs no backend for hashing and behaves identically on the unit and on a host.
// SPDX-License-Identifier: GPL-3.0-only
#pragma once
#include "hl_base.h"

namespace hl
{
constexpr size_t kHashLen = 64;

class Sha512
{
  public:
    Sha512() { reset(); }
    void reset();
    void update(const uint8_t *data, size_t n);
    void update(Bytes b) { update(b.data, b.size); }
    void finish(uint8_t out[kHashLen]);

  private:
    void block(const uint8_t *p);
    uint64_t h_[8];
    uint64_t len_; // in bytes
    uint8_t buf_[128];
    size_t fill_;
};
void sha512(Bytes data, uint8_t out[kHashLen]);

class HmacSha512
{
  public:
    HmacSha512(const uint8_t *key, size_t n);
    void update(const uint8_t *d, size_t n) { inner_.update(d, n); }
    void update(Bytes b) { inner_.update(b); }
    void finish(uint8_t out[kHashLen]);

  private:
    Sha512 inner_;
    uint8_t opad_[128];
};
// out_len <= 64 * 255.
void hkdfSha512(Bytes ikm, Bytes salt, Bytes info, uint8_t *out, size_t out_len);

bool hexDecode(const char *s, size_t n, uint8_t *out, size_t out_len); // exactly out_len bytes
void hexEncode(const uint8_t *in, size_t n, char *out);               // writes 2n chars + NUL
} // namespace hl
