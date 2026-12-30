// E-Ink screens of a Holdline unit, as InkHUD applets.
// SPDX-License-Identifier: GPL-3.0-only
//
// InkHUD is upstream's E-Ink user interface. Its Windows-1250 fonts (selected by the
// OLED_CS build flag) cover Czech and Polish at the same time, which the older screen
// stack cannot do. One button: short press = next screen, long press = the screen's action.
// NOT YET TESTED ON HARDWARE.
#pragma once
#include "configuration.h"

#ifdef MESHTASTIC_INCLUDE_INKHUD
#include "graphics/niche/InkHUD/Applet.h"
#include "graphics/niche/InkHUD/InkHUD.h"

namespace NicheGraphics::InkHUD
{
// What the screens share: a text longer than the screen is shown page by page, never cut off.
class HoldlineApplet : public Applet
{
  public:
    virtual void changed() { requestUpdate(); } // something it may show is different now
    void onActivate() override { setInputsSubscribed(BUTTON_LONG, true); }

  protected:
    // Draws page `page` of `text` in the current font, from `top` (page 0: from `first`) down to `bottom`.
    // Returns the number of pages. A `page` that does not exist becomes 0.
    uint8_t printPage(const std::string &text, int16_t first, int16_t top, int16_t bottom, uint8_t &page);
    std::string pageMark(uint8_t page, uint8_t pages); // " · p. 1/2", or nothing for a single page

  private:
    size_t fitting(const std::string &text, size_t from, int16_t height);
};

// The alerts that are valid now, in the unit's language (SPEC 5.4). Several alerts, and the pages of a long
// one, take turns every minute. Long press: the next one at once, or the text size if there is only one page.
// Short press on an alert that nobody has confirmed: confirm it (SPEC 5.9). After that it leads to the next screen.
class HoldlineAlertApplet : public HoldlineApplet
{
  public:
    void showNew(uint32_t msg_id); // a new alert: this screen now, with a full refresh
    bool tick(uint32_t uptime);    // about once a second. True: the screen is about to change
    void changed() override;
    void onForeground() override { shownId = 0; }
    void onRender(bool full) override;
    void onButtonLongPress() override;
    void onButtonShortPress() override;
    void onShutdown() override;

  private:
    void turn();
    size_t index = 0;            // which of the valid alerts
    uint8_t page = 0, pages = 1; // of its text
    uint32_t msgId = 0;          // the alert on the screen, 0 = none
    uint32_t shownId = 0, shownAt = 0; // the one drawn last, and the uptime when it came to the screen
    uint32_t known = 0;          // the valid alerts at the last look, as one number
    bool off = false;            // the picture that stays while the unit has no power
};

// The authority's answers (SPEC 5.5). Long press: next page, then the next entry.
class HoldlineFaqApplet : public HoldlineApplet
{
  public:
    void onForeground() override;
    void onRender(bool full) override;
    void onButtonLongPress() override;

  private:
    size_t index = 0;
    uint8_t page = 0, pages = 1;
};

// Ask the authority with predefined questions, see the state of own questions, change
// the display language (SPEC 5.5, 5.6), and read what the unit reports to the crisis centre
// (SPEC 5.9). Long press opens the list; then short press = next item, long press = choose.
class HoldlineAskApplet : public HoldlineApplet
{
  public:
    void onForeground() override;
    void onBackground() override { setSelecting(false); }
    void onRender(bool full) override;
    void onButtonLongPress() override;
    void onButtonShortPress() override;

  private:
    void setSelecting(bool on);
    void renderReport();
    uint8_t firstItem();
    bool selecting = false;
    bool report = false; // the text about the reports is open
    uint8_t page = 0, pages = 1;
    uint8_t item = 0;       // number of a question category, then kLanguage, kReport, kBack
    std::string lastResult; // feedback line after sending
};
} // namespace NicheGraphics::InkHUD

// Called from the variant's nicheGraphics.h (patched by apply-overlay.sh) in place of the
// stock applet list.
void holdlineAddApplets(NicheGraphics::InkHUD::InkHUD *inkhud);
#endif

// The module tells the screens what happened. No-ops on builds without InkHUD.
void holdlineUiAlert(uint32_t msg_id); // a new alert
void holdlineUiChanged();              // anything else
bool holdlineUiTick(uint32_t uptime);  // about once a second. True: the screen is about to change
