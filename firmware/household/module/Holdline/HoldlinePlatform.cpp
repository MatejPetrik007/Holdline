// Storage, clock, randomness and battery for the unit engine.
// SPDX-License-Identifier: GPL-3.0-only
#include "FSCommon.h"
#include "HoldlineModule.h"
#include "PowerStatus.h"
#include "RTC.h"
#include "configuration.h"
#include "core/hl_crypto.h"
#include "main.h"
#include "mesh/HardwareRNG.h"
#include "mesh/NodeDB.h"
#ifdef ARCH_ESP32
#include <esp_attr.h>
#include <esp_rtc_time.h>
#include <esp_system.h>
#include <nvs.h>
#endif

namespace
{
#ifdef FSCom
// Blobs live in /hl/<name>. A write goes to a temporary file first and is renamed over the
// old one, so a power cut leaves either the old or the new content, never half of each.
class FsStorage : public hl::Storage
{
  public:
    bool read(const char *name, uint8_t *buf, size_t cap, size_t &n) override
    {
        char path[40];
        snprintf(path, sizeof(path), "/hl/%s", name);
        auto f = FSCom.open(path, FILE_O_READ);
        if (!f)
            return false;
        size_t size = f.size();
        bool ok = size <= cap && (size_t)f.read(buf, size) == size;
        f.close();
        n = size;
        return ok;
    }
    bool write(const char *name, hl::Bytes data) override
    {
        char path[40], tmp[44];
        snprintf(path, sizeof(path), "/hl/%s", name);
        snprintf(tmp, sizeof(tmp), "/hl/%s.tmp", name);
        FSCom.mkdir("/hl");
        auto f = FSCom.open(tmp, FILE_O_WRITE);
        if (!f)
            return false;
        bool ok = f.write(data.data, data.size) == data.size;
        f.flush();
        f.close();
        if (!ok) {
            FSCom.remove(tmp);
            return false;
        }
        return renameFile(tmp, path);
    }
    void remove(const char *name) override
    {
        char path[40];
        snprintf(path, sizeof(path), "/hl/%s", name);
        FSCom.remove(path);
    }
};
#else
class FsStorage : public hl::Storage // boards without a filesystem keep nothing
{
  public:
    bool read(const char *, uint8_t *, size_t, size_t &) override { return false; }
    bool write(const char *, hl::Bytes) override { return false; }
    void remove(const char *) override {}
};
#endif

#ifdef ARCH_ESP32
// When the unit's clock was last written to flash, by the RTC timer. The timer and this memory both go on through
// a restart and through deep sleep. After a power cut they start anew, and the check does not fit.
struct ClockMark {
    uint64_t rtcUs;
    uint32_t check;
};
RTC_NOINIT_ATTR ClockMark clockMark;
uint32_t checkOf(uint64_t us) { return ((uint32_t)us ^ (uint32_t)(us >> 32)) * 2654435761u ^ 0x484c434bu; }
#endif

// The last packet heard from a crisis-centre radio.
struct {
    uint32_t at = 0;
    uint8_t hops = hl::kHopsUnknown;
    int8_t snr = 0;
    int16_t rssi = 0;
} centre;

hl::RestartReason restartReason()
{
#ifdef ARCH_ESP32
    switch (esp_reset_reason()) {
    case ESP_RST_POWERON:
    case ESP_RST_EXT: // the reset button
        return hl::RestartReason::PowerOn;
    case ESP_RST_SW:
        return hl::RestartReason::Requested;
    case ESP_RST_PANIC:
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT:
        return hl::RestartReason::Crash;
    case ESP_RST_BROWNOUT:
        return hl::RestartReason::VoltageDrop;
    case ESP_RST_DEEPSLEEP: // it was switched off, or the battery was empty (HoldlinePower.cpp)
        return hl::RestartReason::Woken;
    default:
        break;
    }
#endif
    return hl::RestartReason::Unknown;
}

class DevicePlatform : public hl::Platform
{
  public:
    uint32_t uptimeSeconds() override
    {
        // millis() wraps after 49 days; count the wraps.
        uint32_t ms = millis();
        if (ms < lastMs_)
            wraps_++;
        lastMs_ = ms;
        return (uint32_t)((((uint64_t)wraps_ << 32) | ms) / 1000);
    }
    // Only a clock set by GPS, NTP or the phone counts; the bare RTC of a unit that lost
    // power does not.
    uint32_t rtcSeconds() override { return getValidTime(RTCQualityFromNet); }
#ifdef ARCH_ESP32
    void clockSaved() override
    {
        clockMark.rtcUs = esp_rtc_get_time_us();
        clockMark.check = checkOf(clockMark.rtcUs);
    }
    uint32_t secondsSinceClockSaved() override
    {
        const uint64_t t = esp_rtc_get_time_us();
        return clockMark.check == checkOf(clockMark.rtcUs) && t > clockMark.rtcUs ? (uint32_t)((t - clockMark.rtcUs) / 1000000) : 0;
    }
#endif

    void health(hl::Health &h) override
    {
        hl::Version v;
        hl::parseVersion(HOLDLINE_VERSION, strlen(HOLDLINE_VERSION), v);
        h.version = hl::packVersion(v);
        h.battery = holdline::batteryPercent();
        h.external_power = powerStatus && (powerStatus->getHasUSB() || powerStatus->getIsCharging());
        h.restart = restartReason();
        h.error = (uint8_t)error_code;
        h.heard_at = centre.at;
        h.hops = centre.hops;
        h.snr = centre.snr;
        h.rssi = centre.rssi;
    }

  private:
    uint32_t lastMs_ = 0, wraps_ = 0;
};
} // namespace

namespace holdline
{
hl::Storage &storage()
{
    static FsStorage s;
    return s;
}
hl::Platform &platform()
{
    static DevicePlatform p;
    return p;
}
uint8_t batteryPercent()
{
    if (!powerStatus || !powerStatus->getHasBattery())
        return hl::kBatteryUnknown;
    uint8_t pct = powerStatus->getBatteryChargePercent();
    return pct > 100 ? 100 : pct;
}
void noteCentreHeard(int8_t hops, float snr, int32_t rssi)
{
    const uint32_t up = platform().uptimeSeconds();
    centre.at = up ? up : 1; // 0 = never
    centre.hops = hops < 0 ? hl::kHopsUnknown : (uint8_t)hops;
    centre.snr = (int8_t)snr;
    centre.rssi = (int16_t)rssi;
}
bool batteryEmpty() { return powerStatus && powerStatus->getHasBattery() && powerStatus->getBatteryVoltageMv() < 3300; }
void forgetPairedPhones()
{
#ifdef ARCH_ESP32
    // Where NimBLE keeps its bonds. Erased here, because the Bluetooth stack may not be running.
    nvs_handle_t h;
    if (nvs_open("nimble_bond", NVS_READWRITE, &h) == ESP_OK) {
        nvs_erase_all(h);
        nvs_commit(h);
        nvs_close(h);
    }
#endif
}
} // namespace holdline

namespace hl
{
bool randomBytes(uint8_t *out, size_t n)
{
    // Upstream's hardware RNG wrapper (ESP32: esp_fill_random with the radio's entropy).
    // No fallback: without secure randomness the key agreement is refused.
    return HardwareRNG::fill(out, n, true);
}
} // namespace hl
