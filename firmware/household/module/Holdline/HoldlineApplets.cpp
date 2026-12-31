// SPDX-License-Identifier: GPL-3.0-only
#include "HoldlineApplets.h"
#include "HoldlineModule.h"

#ifndef MESHTASTIC_INCLUDE_INKHUD
void holdlineUiAlert(uint32_t) {}
void holdlineUiChanged() {}
bool holdlineUiTick(uint32_t) { return false; }
#else

using namespace NicheGraphics;

namespace
{
constexpr uint32_t kTurnS = 60;    // how long one page of one alert stays on the screen
constexpr uint32_t kReturnS = 120; // this long after the last press on another screen, the alerts come back
constexpr uint32_t kReadS = 4;     // a press so soon after an alert has come to the screen was not meant for it
constexpr uint8_t kLanguage = hl::kQuestionCategories + 1, kReport = kLanguage + 1, kBack = kReport + 1; // after the questions

InkHUD::HoldlineAlertApplet *alertApplet = nullptr;
InkHUD::HoldlineFaqApplet *faqApplet = nullptr;
InkHUD::HoldlineAskApplet *askApplet = nullptr;
uint8_t messageBuf[hl::kMaxSealedMessage];
uint32_t lastTurn = 0; // uptime of the last turn, or of the last press on another screen

std::string s(hl::Str v) { return std::string(v.data, v.size); }
const char *lang() { return holdlineModule->unit().language(); }
std::string ui(hl::Ui id) { return hl::uiText(id, lang()); }
std::string timeNote(hl::Ui what, uint32_t t)
{
    char b[48];
    hl::timeNote(what, lang(), t, b, sizeof(b));
    return b;
}
void touched() { lastTurn = holdline::platform().uptimeSeconds(); }
std::string reportNote() // empty when the crisis centre has switched the reports off
{
    const hl::ReportInfo info = holdlineModule->unit().reportInfo();
    char b[160] = "";
    if (info.on)
        hl::reportNote(lang(), info.sent_ago_s, info.received, info.next_s, b, sizeof(b));
    return b;
}
void pressed() // somebody is there: the light has done its job
{
    touched();
    holdline::light(0);
}

// The valid alerts as one number: another one when an alert arrives, expires or is cancelled.
uint32_t validAlerts()
{
    uint32_t sum = 0;
    hl::AlertInfo a;
    for (size_t i = 0; holdlineModule->unit().alertInfo(i, a); i++)
        sum = (sum ^ a.msg_id ^ (uint32_t)a.key_id << 16) * 16777619u + 1;
    return sum;
}
} // namespace

void holdlineAddApplets(InkHUD::InkHUD *inkhud)
{
    alertApplet = new InkHUD::HoldlineAlertApplet;
    faqApplet = new InkHUD::HoldlineFaqApplet;
    askApplet = new InkHUD::HoldlineAskApplet;
    inkhud->addApplet("Holdline", alertApplet, true, true, 0); // active, shown automatically, tile 0
    inkhud->addApplet("Holdline FAQ", faqApplet, true, false);
    inkhud->addApplet("Holdline Ask", askApplet, true, false);
}

void holdlineUiAlert(uint32_t msg_id)
{
    if (alertApplet)
        alertApplet->showNew(msg_id);
}

void holdlineUiChanged()
{
    if (!alertApplet)
        return;
    alertApplet->changed();
    faqApplet->changed();
    askApplet->changed();
}

bool holdlineUiTick(uint32_t uptime) { return alertApplet && alertApplet->tick(uptime); }

// ------------------------------------------------------------------ text in pages
// How much of `text` from `from` on fits into `height`, in whole words.
size_t InkHUD::HoldlineApplet::fitting(const std::string &text, size_t from, int16_t height)
{
    auto fits = [&](size_t n) { return (int32_t)getWrappedTextHeight(0, width(), text.substr(from, n)) <= height; };
    const size_t rest = text.size() - from;
    if (fits(rest))
        return rest;
    std::vector<size_t> ends; // lengths up to the end of each word
    for (size_t i = from; i < text.size(); i++)
        if (text[i] == ' ' || text[i] == '\n')
            ends.push_back(i + 1 - from);
    size_t fit = 0, over = ends.size() + 1; // that many words fit, that many do not
    while (over - fit > 1) {
        const size_t mid = (fit + over) / 2;
        (fits(ends[mid - 1]) ? fit : over) = mid;
    }
    for (size_t k = fit; k > fit * 2 / 3; k--) // rather a page that ends with a sentence, unless much of it stays empty
        if (ends[k - 1] > 1 && strchr(".!?", text[from + ends[k - 1] - 2]))
            return ends[k - 1];
    return fit ? ends[fit - 1] : ends.empty() ? rest : ends[0]; // a word larger than the screen: go on all the same
}

uint8_t InkHUD::HoldlineApplet::printPage(const std::string &text, int16_t first, int16_t top, int16_t bottom, uint8_t &page)
{
    std::vector<std::pair<size_t, size_t>> parts; // from, length
    size_t from = 0;
    do {
        const size_t n = from < text.size() ? fitting(text, from, bottom - (parts.empty() ? first : top)) : 0;
        parts.push_back({from, n});
        from += n;
    } while (from < text.size() && parts.size() < 99);
    if (page >= parts.size())
        page = 0;
    printWrapped(0, page ? top : first, width(), text.substr(parts[page].first, parts[page].second));
    return (uint8_t)parts.size();
}

std::string InkHUD::HoldlineApplet::pageMark(uint8_t page, uint8_t pages)
{
    return pages > 1 ? " · " + ui(hl::Ui::Page) + " " + std::to_string(page + 1) + "/" + std::to_string(pages) : "";
}

// ------------------------------------------------------------------ alerts
void InkHUD::HoldlineAlertApplet::showNew(uint32_t msg_id)
{
    msgId = msg_id;
    page = 0;
    changed();
    touched();
    requestAutoshow();
    // forceUpdate(), because the type asked for with requestUpdate() is lost when the screen comes to the front.
    inkhud->forceUpdate(Drivers::EInk::UpdateTypes::FULL, true); // SPEC 5.4: a full refresh for an alert
}

// Stay with the alert on the screen while it is valid; otherwise start from the newest.
void InkHUD::HoldlineAlertApplet::changed()
{
    known = validAlerts();
    hl::AlertInfo a;
    for (index = 0; holdlineModule->unit().alertInfo(index, a) && a.msg_id != msgId;)
        index++;
    if (!holdlineModule->unit().alertInfo(index, a))
        index = page = 0;
    requestUpdate();
}

void InkHUD::HoldlineAlertApplet::turn()
{
    if (++page < pages)
        return;
    page = 0;
    const size_t n = holdlineModule->unit().validAlerts();
    index = n ? (index + 1) % n : 0;
}

bool InkHUD::HoldlineAlertApplet::tick(uint32_t uptime)
{
    if (validAlerts() != known) { // one has just expired
        changed();
        lastTurn = uptime;
        return isForeground();
    }
    if (!known || uptime - lastTurn < (isForeground() ? kTurnS : kReturnS))
        return false;
    lastTurn = uptime;
    if (!isForeground())
        requestAutoshow();
    else if (pages > 1 || holdlineModule->unit().validAlerts() > 1)
        turn();
    else
        return false; // the only page of the only alert is already there
    requestUpdate();
    return true;
}

void InkHUD::HoldlineAlertApplet::onButtonLongPress()
{
    pressed();
    if (pages > 1 || holdlineModule->unit().validAlerts() > 1)
        turn();
    else
        holdlineModule->textSizeSmall = !holdlineModule->textSizeSmall;
    requestUpdate();
}

// This input is on only while the alert on the screen waits for somebody to confirm it. Then the next such alert comes.
void InkHUD::HoldlineAlertApplet::onButtonShortPress()
{
    pressed();
    const uint32_t up = holdline::platform().uptimeSeconds();
    if (up - shownAt < kReadS)
        return;
    setInputsSubscribed(BUTTON_SHORT, false); // until the picture shows that there is another one
    holdlineModule->confirmAlert(msgId);
    hl::AlertInfo a;
    for (size_t i = 0; holdlineModule->unit().alertInfo(i, a); i++)
        if (!a.confirmed()) {
            index = i;
            page = 0;
            break;
        }
    requestUpdate();
}

// E-Ink keeps this picture without power, maybe for days: the most severe alert that is valid, until when it is
// valid, and that nothing new will come (SPEC 5.4).
void InkHUD::HoldlineAlertApplet::onShutdown()
{
    off = true;
    index = page = 0;
    hl::AlertInfo a;
    uint8_t worst = 0;
    for (size_t i = 0; holdlineModule->unit().alertInfo(i, a); i++)
        if (a.severity > worst) {
            worst = a.severity;
            index = i;
        }
    requestAutoshow();
}

void InkHUD::HoldlineAlertApplet::onRender(bool)
{
    hl::Unit &unit = holdlineModule->unit();
    const int16_t top = getHeaderHeight() + 2;
    // Height of a note at the bottom, in the small font.
    auto noteHeight = [this](const std::string &note) {
        setFont(fontSmall);
        return note.empty() ? 0 : (int16_t)getWrappedTextHeight(0, width(), parse(note)) + 2;
    };
    std::string foot = off ? ui(holdline::batteryEmpty() ? hl::Ui::BatteryEmpty : hl::Ui::SwitchedOff) : "";

    hl::AlertInfo info;
    hl::Alert alert;
    const size_t count = unit.provisioned() ? unit.validAlerts() : 0;
    if (index >= count)
        index = page = 0;
    const bool any = count && (unit.alertAt(index, info, alert, messageBuf, sizeof(messageBuf)) ||
                               unit.alertAt(index = 0, info, alert, messageBuf, sizeof(messageBuf)));
    pages = 1;
    msgId = any ? info.msg_id : 0;
    if (msgId != shownId) {
        shownId = msgId;
        shownAt = holdline::platform().uptimeSeconds();
    }
    const bool asks = any && !info.confirmed() && !off;
    setInputsSubscribed(BUTTON_SHORT, asks);
    if (!any) {
        const int16_t bottom = height() - noteHeight(foot);
        drawHeader("Holdline");
        setFont(fontMedium);
        printWrapped(0, top, width(), parse(ui(unit.provisioned() ? hl::Ui::NoMessages : hl::Ui::NotProvisioned)));
        setFont(fontSmall);
        printWrapped(0, bottom, width(), parse(foot));
        return;
    }

    std::string title = ui(info.severity >= hl::kWarning ? hl::Ui::AlertTitle : hl::Ui::InfoTitle);
    if (count > 1 && !off) // without power nobody can turn to the others
        title += " " + std::to_string(index + 1) + "/" + std::to_string(count);

    hl::Chosen chosen = hl::chooseText(alert, lang());
    const std::string text = parse(s(chosen.text));
    std::string note, when;
    if (off)
        foot = timeNote(hl::Ui::ValidUntil, info.expires_at) + " · " + foot;
    else {
        if (chosen.is_fallback) { // "original PL · no translation was sent"
            char b[96];
            hl::originalNote(lang(), chosen.lang, b, sizeof(b));
            note = b;
        }
        if (info.confirmed())
            note = ui(info.confirmationKnown() ? hl::Ui::ConfirmationKnown : hl::Ui::Confirmed) + (note.empty() ? "" : " · " + note);
        foot = timeNote(hl::Ui::Issued, info.issued_at) + (note.empty() ? "" : " · " + note); // an old alert must look old
    }
    int16_t low = height();
    if (asks) { // what to do with the button, white on black
        setFont(fontSmall);
        low -= fontSmall.lineHeight() + 3;
        fillRect(0, low + 1, width(), height() - low - 1, BLACK);
        setTextColor(WHITE);
        printAt(width() / 2, low + 2, parse(ui(hl::Ui::ConfirmHint)), CENTER);
        setTextColor(BLACK);
    }

    // The larger font if the text fits. The user can force the small one (accessibility: more text at once).
    int16_t bottom = low - noteHeight(foot);
    auto fits = [&](AppletFont font) {
        setFont(font);
        return top + (int32_t)getWrappedTextHeight(0, width(), text) <= bottom;
    };
    if (holdlineModule->textSizeSmall || !fits(fontMedium)) {
        if (!fits(fontSmall) && !off) { // the text needs the bottom line: the time goes to the header, without the word "Issued"
            when = timeNote(hl::Ui::Issued, info.issued_at);
            when = when.substr(when.find(' ') + 1);
            foot = note;
            bottom = low - noteHeight(foot);
        }
        setFont(fontSmall);
    } else
        setFont(fontMedium);
    pages = printPage(text, top, top, bottom, page);
    title += pageMark(page, pages);

    setFont(fontSmall);
    if (!when.empty() && getTextWidth(parse(title + " · " + when)) > width())
        when = when.substr(0, when.find(' ')); // the date is what tells an old alert
    if (!when.empty())
        title += " · " + when;
    drawHeader(parse(title));
    printWrapped(0, bottom, width(), parse(foot));
}

// ------------------------------------------------------------------ FAQ
void InkHUD::HoldlineFaqApplet::onForeground() { pressed(); }

void InkHUD::HoldlineFaqApplet::onRender(bool)
{
    hl::Unit &unit = holdlineModule->unit();
    const size_t count = unit.faqCount();
    const int16_t top = getHeaderHeight() + 2;
    hl::Faq faq;
    if (index >= count)
        index = page = 0;
    pages = 1;
    setFont(fontSmall);
    if (count == 0 || !unit.faqAt(index, faq, messageBuf, sizeof(messageBuf))) {
        drawHeader(parse(ui(hl::Ui::FaqTitle)));
        printWrapped(0, top, width(), parse(ui(hl::Ui::FaqEmpty)));
        return;
    }
    hl::ChosenFaq chosen = hl::chooseFaq(faq, lang());
    const std::string q = parse(s(chosen.question));
    const int16_t first = top + (int16_t)getWrappedTextHeight(0, width(), q) + 3; // the answer starts below the question
    pages = printPage(parse(s(chosen.answer)), first, top, height(), page);
    if (page == 0) {
        printWrapped(0, top, width(), q);
        drawLine(0, first - 2, width() / 3, first - 2, BLACK);
    }
    drawHeader(parse(ui(hl::Ui::FaqTitle) + " " + std::to_string(index + 1) + "/" + std::to_string(count) + pageMark(page, pages)));
}

void InkHUD::HoldlineFaqApplet::onButtonLongPress()
{
    pressed();
    if (++page >= pages) {
        page = 0;
        index++;
    }
    requestUpdate();
}

// ------------------------------------------------------------------ ask / status / language / reports
void InkHUD::HoldlineAskApplet::onForeground() { pressed(); }

uint8_t InkHUD::HoldlineAskApplet::firstItem() { return holdlineModule->unit().isRouter() ? kLanguage : hl::kFirstQuestionCategory; } // a router asks nothing

void InkHUD::HoldlineAskApplet::setSelecting(bool on)
{
    selecting = on;
    report = false;
    setInputsSubscribed(BUTTON_SHORT, on); // while the list is open, a short press moves the marker
}

// SPEC 5.9: the household can read what the unit tells the crisis centre, and when it did so last.
void InkHUD::HoldlineAskApplet::renderReport()
{
    const int16_t top = getHeaderHeight() + 2;
    const std::string note = reportNote();
    const std::string text = note.empty() ? ui(hl::Ui::ReportOff) : note + "\n" + ui(hl::Ui::ReportText);
    setFont(fontSmall);
    pages = printPage(parse(text), top, top, height(), page);
    drawHeader(parse(ui(hl::Ui::ReportTitle) + pageMark(page, pages)));
}

void InkHUD::HoldlineAskApplet::onRender(bool)
{
    if (report) {
        renderReport();
        return;
    }
    hl::Unit &unit = holdlineModule->unit();
    drawHeader(parse(ui(hl::Ui::AskTitle)));
    setFont(fontSmall);
    const int16_t line = fontSmall.lineHeight();
    int16_t y = getHeaderHeight() + 2;
    if (!selecting) {
        // State of the unit's own questions, newest last.
        for (size_t i = 0; i < hl::kQuestionSlots; i++) {
            hl::QuestionInfo q = unit.questionAt(i);
            if (q.state == hl::QuestionState::Empty)
                continue;
            hl::Ui id = q.state == hl::QuestionState::Answered  ? hl::Ui::QuestionAnswered
                        : q.state == hl::QuestionState::Arrived ? hl::Ui::QuestionArrived
                        : q.state == hl::QuestionState::Sent    ? hl::Ui::QuestionSent
                                                                : hl::Ui::QuestionWaiting;
            if (y + line > height() - 2 * line)
                break;
            printAt(0, y, parse("#" + std::to_string(q.question_id) + " " + ui(id)));
            y += line;
        }
        const std::string note = parse(reportNote());
        if (y + line / 2 + (int32_t)getWrappedTextHeight(0, width(), note) <= height() - 2 * line)
            printWrapped(0, y + line / 2, width(), note);
        if (!lastResult.empty())
            printAt(0, height() - 2 * line, parse(lastResult));
        printAt(0, height() - line, parse(ui(unit.isRouter() ? hl::Ui::Language : hl::Ui::AskOpen)));
        return;
    }
    for (uint8_t i = firstItem(); i <= kBack && y + line <= height(); i++) {
        std::string label = i == kLanguage ? ui(hl::Ui::Language)
                            : i == kReport ? ui(hl::Ui::ReportTitle)
                            : i == kBack   ? ui(hl::Ui::Back)
                                           : hl::categoryLabel(i, lang());
        printAt(0, y, parse((i == item ? "> " : "  ") + label));
        y += line;
    }
    if (y + line <= height())
        printAt(0, height() - line, parse(ui(item < kLanguage ? hl::Ui::AskHint : hl::Ui::ChooseHint)));
}

void InkHUD::HoldlineAskApplet::onButtonShortPress()
{
    pressed();
    if (++item > kBack)
        item = firstItem();
    requestUpdate();
}

void InkHUD::HoldlineAskApplet::onButtonLongPress()
{
    pressed();
    if (report) {
        if (++page >= pages)
            report = false;
    } else if (!selecting) {
        item = firstItem();
        lastResult.clear();
        setSelecting(true);
    } else if (item == kLanguage) {
        holdlineModule->cycleLanguage(); // SPEC 5.6: the one setting a user may change here
    } else if (item == kReport) {
        setSelecting(false);
        report = true;
        page = 0;
    } else if (item == kBack) {
        setSelecting(false);
    } else {
        uint32_t wait = 0;
        hl::Result r = holdlineModule->ask(hl::categoryQuestion(item, lang()), item, wait);
        char buf[80] = ""; // when it has worked, the list of questions says how far this one is
        if (r == hl::Result::RateLimited)
            snprintf(buf, sizeof(buf), hl::uiText(hl::Ui::QuestionTooSoon, lang()), (unsigned)((wait + 59) / 60));
        else if (r == hl::Result::NotProvisioned)
            snprintf(buf, sizeof(buf), "%s", hl::uiText(hl::Ui::NotProvisioned, lang()));
        else if (r != hl::Result::Ok)
            snprintf(buf, sizeof(buf), "%s", hl::resultName(r));
        lastResult = buf;
        setSelecting(false);
    }
    requestUpdate();
}
#endif
