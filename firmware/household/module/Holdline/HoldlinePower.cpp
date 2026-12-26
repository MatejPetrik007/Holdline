// What a solar unit does after its battery was empty (SPEC 5.7).
// SPDX-License-Identifier: GPL-3.0-only
//
// Under 3.1 V upstream switches everything off and lets a timer wake the unit; config.power.sds_secs makes that
// once an hour. A full start takes minutes until the next look at the battery and would drain what is left, night
// after night. So the unit looks first and goes back to sleep until the panel has put some charge into the cell.
// NOT YET TESTED ON HARDWARE.
#include "HoldlineModule.h"
#include "configuration.h"

#if defined(ARCH_ESP32) && defined(BATTERY_PIN) && defined(ADC_CHANNEL)
#include "sleep.h"
#include <esp_adc/adc_cali.h>
#include <esp_adc/adc_cali_scheme.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_attr.h>
#include <esp_sleep.h>

namespace
{
constexpr uint32_t kStartMv = 3400;    // a cell at rest under this is still as good as empty
constexpr uint16_t kMaxRefusals = 48;  // after two days start in any case: the measurement itself may be wrong
RTC_DATA_ATTR uint16_t refusals = 0;   // survives deep sleep

// The cell's voltage, 0 if it cannot be measured. Everything is given back afterwards: upstream opens the
// converter itself later on.
uint32_t batteryMv()
{
#if defined(BAT_MEASURE_ADC_UNIT) && BAT_MEASURE_ADC_UNIT == 2
    const adc_unit_t unit = ADC_UNIT_2;
#else
    const adc_unit_t unit = ADC_UNIT_1;
#endif
#ifdef ADC_ATTENUATION
    const adc_atten_t atten = ADC_ATTENUATION;
#else
    const adc_atten_t atten = ADC_ATTEN_DB_12;
#endif
#ifdef ADC_CTRL // switches the voltage divider on
    pinMode(ADC_CTRL, OUTPUT);
    digitalWrite(ADC_CTRL, ADC_CTRL_ENABLED);
    delay(10);
#endif
    pinMode(BATTERY_PIN, INPUT); // no pull-up
    adc_oneshot_unit_init_cfg_t unitConfig = {};
    unitConfig.unit_id = unit;
    adc_oneshot_chan_cfg_t channelConfig = {};
    channelConfig.atten = atten;
    channelConfig.bitwidth = ADC_BITWIDTH_DEFAULT;
    adc_cali_curve_fitting_config_t caliConfig = {};
    caliConfig.unit_id = unit;
    caliConfig.atten = atten;
    caliConfig.bitwidth = ADC_BITWIDTH_DEFAULT;

    adc_oneshot_unit_handle_t adc = nullptr;
    adc_cali_handle_t cali = nullptr;
    int sum = 0, n = 0;
    if (adc_oneshot_new_unit(&unitConfig, &adc) == ESP_OK) {
        if (adc_oneshot_config_channel(adc, ADC_CHANNEL, &channelConfig) == ESP_OK &&
            adc_cali_create_scheme_curve_fitting(&caliConfig, &cali) == ESP_OK) {
            for (int i = 0; i < 16; i++) {
                int raw = 0, mv = 0;
                if (adc_oneshot_read(adc, ADC_CHANNEL, &raw) == ESP_OK && adc_cali_raw_to_voltage(cali, raw, &mv) == ESP_OK) {
                    sum += mv;
                    n++;
                }
            }
            adc_cali_delete_scheme_curve_fitting(cali);
        }
        adc_oneshot_del_unit(adc);
    }
#ifdef ADC_CTRL
    digitalWrite(ADC_CTRL, !ADC_CTRL_ENABLED);
#endif
    return n ? (uint32_t)((float)sum / n * (float)(ADC_MULTIPLIER)) : 0;
}
} // namespace

// Upstream's hook at the start of setup(). Nothing is powered up yet, and the pins are still held the way they were
// left for deep sleep. The console does not exist either: LOG_ would crash here.
void earlyInitVariant()
{
    if (esp_sleep_get_wakeup_cause() != ESP_SLEEP_WAKEUP_TIMER) {
        refusals = 0;
        return; // switched on, restarted, or woken with the button: start in any case
    }
    const uint32_t mv = batteryMv();
    if (mv < 2000 || mv >= kStartMv || ++refusals >= kMaxRefusals) { // under 2 V it is not the cell that was measured
        refusals = 0;
        return;
    }
#ifdef LED_POWER
    digitalWrite(LED_POWER, !LED_STATE_ON);
#endif
    pinMode(BUTTON_PIN, INPUT_PULLUP); // cpuDeepSleep() waits until nobody presses it
    cpuDeepSleep(holdline::kEmptySleepS * 1000);
}
#endif
