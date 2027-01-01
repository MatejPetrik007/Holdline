// SPDX-License-Identifier: GPL-3.0-only
#include "hl_report.h"
#include "hl_crypto.h"
#include "hl_sha512.h"
#include <initializer_list>

namespace hl
{
size_t encodeStatus(const Status &s, uint8_t out[kStatusMax])
{
    const Health &h = s.health;
    out[0] = kStatusFormat;
    out[1] = s.reason;
    out[2] = h.battery;
    out[3] = (uint8_t)((h.external_power ? 1 : 0) | (s.router ? 2 : 0));
    out[4] = (uint8_t)s.n_alerts;
    uint8_t *p = out + 5;
    for (size_t i = 0; i < s.n_alerts; i++, p += 5) {
        wr32(p, s.alerts[i].msg_id);
        p[4] = s.alerts[i].state;
    }
    if (s.reason == kStatusAlert)
        return (size_t)(p - out);
    const uint32_t hours = s.uptime_s / 3600, silent = (s.uptime_s - h.heard_at) / 60;
    wr32(p, h.version);
    wr16(p + 4, hours > 0xffff ? 0xffff : (uint16_t)hours);
    wr16(p + 6, s.starts);
    p[8] = s.crashes;
    p[9] = (uint8_t)h.restart;
    p[10] = h.error;
    p[11] = s.refused;
    p[12] = s.refused_why;
    p[13] = h.heard_at ? h.hops : kHopsUnknown;
    p[14] = (uint8_t)h.snr;
    p[15] = h.rssi >= 0 ? 0 : h.rssi < -255 ? 255 : (uint8_t)-h.rssi;
    wr16(p + 16, !h.heard_at || silent > 0xffff ? 0xffff : (uint16_t)silent);
    wr32(p + 18, s.bulletin);
    return (size_t)(p + 22 - out);
}

Result sealStatus(const uint8_t unit_key[32], uint32_t unit_id, uint32_t report_id, Bytes status, uint8_t out[kMaxPayload], size_t &out_len)
{
    if (status.size == 0 || status.size > kMaxChunk - kGcmTagLen)
        return Result::TooLarge;
    Header h;
    h.type = kStatus;
    h.msg_id = report_id;
    h.epoch = unit_id; // selects the per-unit key, as in a QUESTION
    writeHeader(h, out);
    uint8_t nonce[12] = {0};
    wr32(nonce, unit_id);
    wr32(nonce + 4, report_id);
    nonce[11] = 2; // a question has 1 here, so the two counters cannot meet
    uint8_t *ct = out + kHeaderLen;
    if (!aes256GcmSeal(unit_key, nonce, Bytes(out, kHeaderLen), status, ct, ct + status.size))
        return Result::Internal;
    out_len = kHeaderLen + status.size + kGcmTagLen;
    return Result::Ok;
}

uint32_t receiptRef(const uint8_t unit_key[32], uint8_t type, uint32_t unit_id, uint32_t msg_id)
{
    uint8_t in[9], mac[kHashLen];
    in[0] = type;
    wr32(in + 1, unit_id);
    wr32(in + 5, msg_id);
    HmacSha512 h(unit_key, 32);
    h.update((const uint8_t *)"HLv2-rcpt", 9);
    h.update(in, sizeof(in));
    h.finish(mac);
    return rd32(mac);
}

// ------------------------------------------------------------------ schedule
namespace
{
constexpr uint32_t kMaxIntervalS = 30 * 86400, kMaxWindowS = 86400;
constexpr uint32_t kFloodS = 15; // the alert itself is still on its way through the network
constexpr uint32_t kSoonerS[] = {3600, 4 * 3600};

uint32_t between(uint32_t min, uint32_t max, uint32_t value) { return value < min ? min : value > max ? max : value; }
// Somewhere in [0, n). Only to spread the units; without randomness the middle has to do.
uint32_t below(uint32_t n)
{
    uint8_t r[4];
    return n == 0 ? 0 : randomBytes(r, sizeof(r)) ? rd32(r) % n : n / 2;
}
} // namespace

void ReportSchedule::configure(uint32_t interval_s)
{
    interval_ = interval_s == kReportsOff ? kReportsOff : interval_s == 0 ? kReportIntervalS : between(kReportMinIntervalS, kMaxIntervalS, interval_s);
}

void ReportSchedule::start(uint32_t now_s, bool first)
{
    if (!on())
        return;
    first_ = first;
    unconfirmed_ = 0;
    // After a power cut all units start together. After an update it is one unit, and somebody waits for the news.
    regular_at_ = now_s + 60 + below(first ? 540 : interval_ / 4);
}

void ReportSchedule::alert(uint32_t now_s, uint32_t window_s)
{
    if (!on() || window_s == kReportsOff)
        return;
    const uint32_t planned = alert_at_;
    alert_from_ = now_s;
    window_ = between(kReportMinWindowS, kMaxWindowS, window_s ? window_s : kReportWindowS);
    place_ = kFloodS + below(window_ - kFloodS);
    period_ = 0;
    planAlert(now_s);
    if (planned > now_s && planned < alert_at_)
        alert_at_ = planned; // the report about an earlier alert covers this one too
}

void ReportSchedule::noAlert()
{
    if (period_ >= 2)
        alert_at_ = 0;
}

void ReportSchedule::planAlert(uint32_t now_s)
{
    for (;; period_++) {
        const uint32_t from = period_ ? window_ << (period_ - 1) : 0;
        if (period_ >= 2 && from >= interval_) { // from here on the regular reports do
            alert_at_ = 0;
            return;
        }
        // Not to the second, so that two units that have disturbed each other once do not do so every time.
        alert_at_ = alert_from_ + from + (period_ ? place_ << (period_ - 1) : place_) + below(from / 16);
        if (alert_at_ > now_s)
            return;
    }
}

uint8_t ReportSchedule::due(uint32_t now_s) const
{
    if (on() && alert_at_ && now_s >= alert_at_)
        return kStatusAlert;
    if (on() && regular_at_ && now_s >= regular_at_)
        return first_ ? kStatusFirst : kStatusRegular;
    return 0;
}

void ReportSchedule::sent(uint32_t now_s, uint8_t reason)
{
    if (reason == kStatusAlert) {
        period_++;
        planAlert(now_s);
        return;
    }
    first_ = false;
    regular_sent_ = now_s;
    if (unconfirmed_ < 2 && kSoonerS[unconfirmed_] < interval_ / 2) {
        const uint32_t s = kSoonerS[unconfirmed_++];
        regular_at_ = now_s + s + below(s / 2);
    } else {
        unconfirmed_ = 0;
        regular_at_ = now_s + interval_ / 4 * 3 + below(interval_ / 2);
    }
}

void ReportSchedule::received(uint32_t now_s)
{
    if (!regular_sent_)
        return; // confirmed before
    unconfirmed_ = 0;
    regular_at_ = regular_sent_ + interval_ / 4 * 3 + below(interval_ / 2);
    if (regular_at_ <= now_s) // confirmed very late
        regular_at_ = now_s + 1;
    regular_sent_ = 0;
}

void ReportSchedule::postpone(uint32_t now_s, uint32_t s)
{
    for (uint32_t *at : {&regular_at_, &alert_at_})
        if (*at && now_s >= *at)
            *at = now_s + s;
}

uint32_t ReportSchedule::next(uint32_t now_s) const
{
    uint32_t wait = kReportsOff;
    for (uint32_t at : {regular_at_, alert_at_})
        if (on() && at) {
            const uint32_t w = at > now_s ? at - now_s : 0;
            wait = w < wait ? w : wait;
        }
    return wait;
}
} // namespace hl
