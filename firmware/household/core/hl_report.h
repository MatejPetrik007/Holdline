// STATUS and RECEIPT packets: what a unit reports to the crisis centre, and how the centre says that a report or a
// question has arrived (SPEC 5.9; firmware/protocol/README.md, sections 8 and 9).
// SPDX-License-Identifier: GPL-3.0-only
//
// Only the crisis centre can read a report: it is encrypted with the per-unit key, like a question. What nobody can
// hide is that a unit is transmitting. So when a unit reports, and how much, never depends on what the people in the
// household do. Otherwise a neighbour with a receiver would learn who is at home. A confirmed alert waits for the
// next report, which would have been sent anyway.
#pragma once
#include "hl_base.h"

namespace hl
{
constexpr uint8_t kStatusFormat = 1;
constexpr size_t kStatusAlerts = 4; // alerts in one report
constexpr size_t kStatusMax = 5 + kStatusAlerts * 5 + 22;

enum StatusReason : uint8_t {
    kStatusRegular = 1,
    kStatusFirst = 2, // the first one after the activation, or with a new firmware
    kStatusAlert = 3, // an alert has arrived; without the details below
};
// What has become of an alert in this unit.
constexpr uint8_t kAlertReceived = 1, kAlertConfirmed = 2, kAlertConfirmedInApp = 4;

enum class RestartReason : uint8_t { Unknown = 0, PowerOn = 1, Requested = 2, Crash = 3, VoltageDrop = 4, Woken = 5 };
constexpr uint8_t kHopsUnknown = 0xff;

// What the board knows about itself. The adapter fills it in (Platform::health).
struct Health {
    uint32_t version = 0; // of the running firmware, packVersion()
    uint8_t battery = kBatteryUnknown;
    bool external_power = false;
    RestartReason restart = RestartReason::Unknown;
    uint8_t error = 0; // Meshtastic's last critical error since the start (CriticalErrorCode), 0 = none
    // The last packet of a crisis-centre radio that was heard. The signal is the one of whoever sent it last: that
    // radio itself, when it needed no hops.
    uint32_t heard_at = 0; // uptime, 0 = none yet
    uint8_t hops = kHopsUnknown;
    int8_t snr = 0;   // dB
    int16_t rssi = 0; // dBm
};

struct AlertState {
    uint32_t msg_id = 0;
    uint8_t state = 0; // kAlertReceived | ...
};
struct Status {
    uint8_t reason = kStatusRegular;
    bool router = false;
    AlertState alerts[kStatusAlerts];
    size_t n_alerts = 0;
    Health health;
    // The details, not in a report about an alert:
    uint32_t uptime_s = 0;
    uint16_t starts = 0;     // since the activation, counting on from 65535 to 0
    uint8_t crashes = 0;     // starts after a crash, likewise from 255 to 0
    uint8_t refused = 0;     // messages refused since the centre has confirmed a regular report, at most 255
    uint8_t refused_why = 0; // hl::Result of the last one
    uint32_t bulletin = 0;   // serial of the key bulletin of the root that has signed the unit's bundle
};
// The part that gets encrypted. Returns its length.
size_t encodeStatus(const Status &s, uint8_t out[kStatusMax]);

// Build the single radio packet of a report. `report_id` is the AES-GCM nonce counter of reports: it must never
// repeat for a key. Questions have a counter of their own.
Result sealStatus(const uint8_t unit_key[32], uint32_t unit_id, uint32_t report_id, Bytes status, uint8_t out[kMaxPayload], size_t &out_len);

// How the crisis centre names a question or a report (`type`) in a RECEIPT. Only the unit and the centre can compute
// it, so nobody else can tell whose message has arrived, or make one up.
uint32_t receiptRef(const uint8_t unit_key[32], uint8_t type, uint32_t unit_id, uint32_t msg_id);

// When a unit reports. Times are the uptime in seconds.
//
//   regular   one at a random time soon after the start, then every `interval`, give or take a quarter of it. When the
//             centre does not confirm one, the next two come sooner (after 1 and 4 hours).
//   alerts    one in each of these periods after an alert has come: 0 to 1, 1 to 2, 2 to 4, 4 to 8, ... windows. Where
//             in the first one is random, and in the others it is about the same place. So the next report is never
//             further away than one window, or than the alert is old. The window is chosen so that all units together
//             do not block the radio channel; the centre knows how many there are. It ends when the periods get longer
//             than the regular interval, or when no alert is valid any more, but not before the second report: the
//             first one can get lost.
class ReportSchedule
{
  public:
    void configure(uint32_t interval_s); // 0 = the default
    bool on() const { return interval_ != kReportsOff; }
    void start(uint32_t now_s, bool first);
    void alert(uint32_t now_s, uint32_t window_s); // 0 = the default
    void noAlert();                                // none is valid any more
    uint8_t due(uint32_t now_s) const;             // StatusReason, 0 = nothing to report now
    void sent(uint32_t now_s, uint8_t reason);
    void received(uint32_t now_s); // the centre has confirmed the last regular one
    void postpone(uint32_t now_s, uint32_t s);
    // Seconds until the next one, kReportsOff = there will be none.
    uint32_t next(uint32_t now_s) const;

  private:
    void planAlert(uint32_t now_s);
    uint32_t interval_ = kReportIntervalS;
    uint32_t regular_at_ = 0, regular_sent_ = 0; // 0 = none
    bool first_ = false;
    uint8_t unconfirmed_ = 0; // regular ones in a row
    uint32_t alert_at_ = 0, alert_from_ = 0, window_ = 0;
    uint32_t place_ = 0; // of the report in the first period, in seconds
    uint8_t period_ = 0; // which one `alert_at_` is in
};
} // namespace hl
