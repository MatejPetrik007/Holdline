// SPDX-License-Identifier: GPL-3.0-only
#include "hl_sha512.h"

namespace hl
{
static const uint64_t K[80] = {
    0x428a2f98d728ae22, 0x7137449123ef65cd, 0xb5c0fbcfec4d3b2f, 0xe9b5dba58189dbbc, 0x3956c25bf348b538, 0x59f111f1b605d019,
    0x923f82a4af194f9b, 0xab1c5ed5da6d8118, 0xd807aa98a3030242, 0x12835b0145706fbe, 0x243185be4ee4b28c, 0x550c7dc3d5ffb4e2,
    0x72be5d74f27b896f, 0x80deb1fe3b1696b1, 0x9bdc06a725c71235, 0xc19bf174cf692694, 0xe49b69c19ef14ad2, 0xefbe4786384f25e3,
    0x0fc19dc68b8cd5b5, 0x240ca1cc77ac9c65, 0x2de92c6f592b0275, 0x4a7484aa6ea6e483, 0x5cb0a9dcbd41fbd4, 0x76f988da831153b5,
    0x983e5152ee66dfab, 0xa831c66d2db43210, 0xb00327c898fb213f, 0xbf597fc7beef0ee4, 0xc6e00bf33da88fc2, 0xd5a79147930aa725,
    0x06ca6351e003826f, 0x142929670a0e6e70, 0x27b70a8546d22ffc, 0x2e1b21385c26c926, 0x4d2c6dfc5ac42aed, 0x53380d139d95b3df,
    0x650a73548baf63de, 0x766a0abb3c77b2a8, 0x81c2c92e47edaee6, 0x92722c851482353b, 0xa2bfe8a14cf10364, 0xa81a664bbc423001,
    0xc24b8b70d0f89791, 0xc76c51a30654be30, 0xd192e819d6ef5218, 0xd69906245565a910, 0xf40e35855771202a, 0x106aa07032bbd1b8,
    0x19a4c116b8d2d0c8, 0x1e376c085141ab53, 0x2748774cdf8eeb99, 0x34b0bcb5e19b48a8, 0x391c0cb3c5c95a63, 0x4ed8aa4ae3418acb,
    0x5b9cca4f7763e373, 0x682e6ff3d6b2b8a3, 0x748f82ee5defb2fc, 0x78a5636f43172f60, 0x84c87814a1f0ab72, 0x8cc702081a6439ec,
    0x90befffa23631e28, 0xa4506cebde82bde9, 0xbef9a3f7b2c67915, 0xc67178f2e372532b, 0xca273eceea26619c, 0xd186b8c721c0c207,
    0xeada7dd6cde0eb1e, 0xf57d4f7fee6ed178, 0x06f067aa72176fba, 0x0a637dc5a2c898a6, 0x113f9804bef90dae, 0x1b710b35131c471b,
    0x28db77f523047d84, 0x32caab7b40c72493, 0x3c9ebe0a15c9bebc, 0x431d67c49c100d4c, 0x4cc5d4becb3e42b6, 0x597f299cfc657e2a,
    0x5fcb6fab3ad6faec, 0x6c44198c4a475817};

static inline uint64_t ror(uint64_t x, int n) { return (x >> n) | (x << (64 - n)); }

void Sha512::reset()
{
    static const uint64_t iv[8] = {
        0x6a09e667f3bcc908, 0xbb67ae8584caa73b, 0x3c6ef372fe94f82b, 0xa54ff53a5f1d36f1,
        0x510e527fade682d1, 0x9b05688c2b3e6c1f, 0x1f83d9abfb41bd6b, 0x5be0cd19137e2179};
    memcpy(h_, iv, sizeof(h_));
    len_ = 0;
    fill_ = 0;
}

void Sha512::block(const uint8_t *p)
{
    uint64_t w[16]; // the schedule as a ring: 80 words would be 640 bytes of a small stack
    for (int i = 0; i < 16; i++) {
        w[i] = 0;
        for (int j = 0; j < 8; j++)
            w[i] = w[i] << 8 | p[8 * i + j];
    }
    uint64_t a = h_[0], b = h_[1], c = h_[2], d = h_[3], e = h_[4], f = h_[5], g = h_[6], h = h_[7];
    for (int i = 0; i < 80; i++) {
        if (i >= 16) {
            uint64_t x = w[(i - 15) & 15], y = w[(i - 2) & 15];
            w[i & 15] += (ror(x, 1) ^ ror(x, 8) ^ (x >> 7)) + w[(i - 7) & 15] + (ror(y, 19) ^ ror(y, 61) ^ (y >> 6));
        }
        uint64_t t1 = h + (ror(e, 14) ^ ror(e, 18) ^ ror(e, 41)) + ((e & f) ^ (~e & g)) + K[i] + w[i & 15];
        uint64_t t2 = (ror(a, 28) ^ ror(a, 34) ^ ror(a, 39)) + ((a & b) ^ (a & c) ^ (b & c));
        h = g; g = f; f = e; e = d + t1; d = c; c = b; b = a; a = t1 + t2;
    }
    h_[0] += a; h_[1] += b; h_[2] += c; h_[3] += d; h_[4] += e; h_[5] += f; h_[6] += g; h_[7] += h;
}

void Sha512::update(const uint8_t *data, size_t n)
{
    len_ += n;
    while (n) {
        if (fill_ == 0 && n >= sizeof(buf_)) {
            block(data);
            data += sizeof(buf_);
            n -= sizeof(buf_);
            continue;
        }
        size_t take = sizeof(buf_) - fill_;
        if (take > n)
            take = n;
        memcpy(buf_ + fill_, data, take);
        fill_ += take;
        data += take;
        n -= take;
        if (fill_ == sizeof(buf_)) {
            block(buf_);
            fill_ = 0;
        }
    }
}

void Sha512::finish(uint8_t out[kHashLen])
{
    const uint64_t bits = len_ * 8;
    uint8_t pad[144] = {0x80}; // then zeros and the length in bits as 16 bytes, of which the first 8 stay zero
    const size_t zeros = fill_ < 112 ? 120 - fill_ : 248 - fill_;
    for (int i = 0; i < 8; i++)
        pad[zeros + i] = (uint8_t)(bits >> (56 - 8 * i));
    update(pad, zeros + 8);
    for (int i = 0; i < 64; i++)
        out[i] = (uint8_t)(h_[i / 8] >> (56 - 8 * (i % 8)));
}

void sha512(Bytes data, uint8_t out[kHashLen])
{
    Sha512 s;
    s.update(data);
    s.finish(out);
}

HmacSha512::HmacSha512(const uint8_t *key, size_t n)
{
    uint8_t k[128] = {0};
    if (n > sizeof(k))
        sha512(Bytes(key, n), k);
    else
        memcpy(k, key, n);
    uint8_t ipad[128];
    for (size_t i = 0; i < sizeof(k); i++) {
        ipad[i] = k[i] ^ 0x36;
        opad_[i] = k[i] ^ 0x5c;
    }
    inner_.update(ipad, sizeof(ipad));
    wipe(k, sizeof(k));
    wipe(ipad, sizeof(ipad));
}

void HmacSha512::finish(uint8_t out[kHashLen])
{
    uint8_t ih[kHashLen];
    inner_.finish(ih);
    Sha512 o;
    o.update(opad_, sizeof(opad_));
    o.update(ih, sizeof(ih));
    o.finish(out);
    wipe(opad_, sizeof(opad_));
}

void hkdfSha512(Bytes ikm, Bytes salt, Bytes info, uint8_t *out, size_t out_len)
{
    uint8_t prk[kHashLen];
    static const uint8_t zeroSalt[kHashLen] = {0};
    {
        HmacSha512 ex(salt.size ? salt.data : zeroSalt, salt.size ? salt.size : sizeof(zeroSalt));
        ex.update(ikm);
        ex.finish(prk);
    }
    uint8_t t[kHashLen];
    size_t tLen = 0, done = 0;
    for (uint8_t counter = 1; done < out_len; counter++) {
        HmacSha512 h(prk, sizeof(prk));
        h.update(t, tLen);
        h.update(info);
        h.update(&counter, 1);
        h.finish(t);
        tLen = sizeof(t);
        size_t take = out_len - done < sizeof(t) ? out_len - done : sizeof(t);
        memcpy(out + done, t, take);
        done += take;
    }
    wipe(prk, sizeof(prk));
    wipe(t, sizeof(t));
}

static int nibble(char c)
{
    if (c >= '0' && c <= '9')
        return c - '0';
    if (c >= 'a' && c <= 'f')
        return c - 'a' + 10;
    if (c >= 'A' && c <= 'F')
        return c - 'A' + 10;
    return -1;
}

bool hexDecode(const char *s, size_t n, uint8_t *out, size_t out_len)
{
    if (n != out_len * 2)
        return false;
    for (size_t i = 0; i < out_len; i++) {
        int hi = nibble(s[2 * i]), lo = nibble(s[2 * i + 1]);
        if (hi < 0 || lo < 0)
            return false;
        out[i] = (uint8_t)(hi << 4 | lo);
    }
    return true;
}

void hexEncode(const uint8_t *in, size_t n, char *out)
{
    static const char d[] = "0123456789abcdef";
    for (size_t i = 0; i < n; i++) {
        out[2 * i] = d[in[i] >> 4];
        out[2 * i + 1] = d[in[i] & 15];
    }
    out[2 * n] = 0;
}

void wipe(void *p, size_t n)
{
    volatile uint8_t *v = (volatile uint8_t *)p;
    while (n--)
        *v++ = 0;
}

} // namespace hl
