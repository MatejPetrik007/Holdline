// Display languages: choosing the text to show and the unit's own UI strings.
// SPDX-License-Identifier: GPL-3.0-only
//
// Units never translate (SPEC 5.4). They show the version in the display language
// if the crisis centre sent one, else the original with a note.
#pragma once
#include "hl_codec.h"

namespace hl
{
enum class Ui : uint8_t {
    AlertTitle,     // "! ALERT"
    InfoTitle,
    NoMessages,
    OriginalNote,   // "original %s - no translation was sent"; %s = language code in upper case
    Cancelled,
    FaqTitle,
    FaqEmpty,
    Question,
    Answer,
    QuestionSent,
    QuestionWaiting,
    QuestionAnswered,
    QuestionTooSoon, // "%u min"
    NotProvisioned,
    Language,
    AskTitle,     // "Ask the authority"
    AskOpen,      // how to use the one button: open the list of questions
    AskHint,      // ... and choose a question from it
    Back,
    Issued,     // "Issued"; followed by the date and time
    ValidUntil, // the same
    Page,       // "p."; followed by "1/2"
    BatteryEmpty, // on the screen while the unit is off
    SwitchedOff,
    QuestionArrived,
    ChooseHint,        // as AskHint, for the other items of the list
    ConfirmHint,       // on an alert nobody has confirmed yet
    Confirmed,         // after the time of issue
    ConfirmationKnown, // instead of it, once the crisis centre knows
    ReportTitle,
    ReportText, // what the unit reports
    ReportOff,
    ReportNone, // nothing sent since the start
    ReportLast, // "%u %s", e.g. 5 h
    ReportReceived,    // after ReportLast
    ReportUnconfirmed, // the same
    ReportNext,        // "%u %s"
    Count
};

// Predefined questions a household can send with the unit's one button (SPEC 5.5).
// The category number travels encrypted with the text; 0 means free text. 1 was medical help. It is not offered
// any more, so that nobody waits for an answer here instead of calling 155 or 112; the number stays reserved.
constexpr uint8_t kFirstQuestionCategory = 2, kQuestionCategories = 5; // the first and the last number offered
const char *categoryLabel(uint8_t category, const char *lang); // short, for the list
const char *categoryQuestion(uint8_t category, const char *lang);
// `lang` is "cs", "pl" or "en"; anything else falls back to English.
const char *uiText(Ui id, const char *lang);

constexpr size_t kUiLangs = 3;
extern const char *const kUiLangCodes[kUiLangs]; // "cs", "pl", "en"
const char *nextUiLang(const char *lang);

struct Chosen {
    Str text;
    Str lang;        // language actually shown
    bool is_fallback; // true: `lang` is the original, not the display language
};
Chosen chooseText(const Alert &a, const char *display_lang);
struct ChosenFaq {
    Str question, answer, lang;
    bool is_fallback;
};
ChosenFaq chooseFaq(const Faq &f, const char *display_lang);

// "original PL - no translation was sent" in the display language. Returns the length.
size_t originalNote(const char *display_lang, Str original_lang, char *out, size_t cap);

// "Issued 24.12.2026 17:57" (Ui::Issued) or "Valid until ..." (Ui::ValidUntil), in Central European time (Czechia
// and Poland share it). A unit without a clock can be made to show an old alert, and the time of issue is how
// the reader can tell. Returns the length.
size_t timeNote(Ui what, const char *display_lang, uint32_t t, char *out, size_t cap);

// "Last report 5 h ago, received by the crisis centre. Next one in 19 h." Times in seconds, 0xffffffff = never.
size_t reportNote(const char *display_lang, uint32_t sent_ago_s, bool received, uint32_t next_s, char *out, size_t cap);

// The haptic band and the hub get one event per line, and part of the line is text from a message.
// No character of that text may end the line, or the rest would look like an event of its own.
inline char lineSafe(char c) { return (uint8_t)c < 0x20 || (uint8_t)c == 0x7f ? ' ' : c; }
} // namespace hl
