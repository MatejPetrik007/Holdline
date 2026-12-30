// SPDX-License-Identifier: GPL-3.0-only
#include "hl_text.h"
#include <stdio.h>

namespace hl
{
const char *const kUiLangCodes[kUiLangs] = {"cs", "pl", "en"};

// Order: cs, pl, en. Wording of the alert screen follows the website demo (site/demo.js).
static const char *const kUi[(size_t)Ui::Count][kUiLangs] = {
    {"! VÝSTRAHA", "! ALERT", "! ALERT"},
    {"INFORMACE", "INFORMACJA", "INFORMATION"},
    {"Žádná aktuální zpráva.", "Brak aktualnych wiadomości.", "No current messages."},
    {"originál %s · překlad nebyl odeslán", "oryginał %s · tłumaczenie nie zostało wysłane", "original %s · no translation was sent"},
    {"ODVOLÁNO", "ODWOŁANO", "CANCELLED"},
    {"Otázky a odpovědi", "Pytania i odpowiedzi", "Questions and answers"},
    {"Zatím žádné odpovědi.", "Brak odpowiedzi.", "No answers yet."},
    {"Otázka", "Pytanie", "Question"},
    {"Odpověď", "Odpowiedź", "Answer"},
    {"Dotaz odeslán", "Pytanie wysłane", "Question sent"},
    {"Dotaz čeká na odeslání", "Pytanie czeka na wysłanie", "Question waiting to be sent"},
    {"Na váš dotaz přišla odpověď", "Jest odpowiedź na Twoje pytanie", "Your question was answered"},
    {"Další dotaz za %u min", "Kolejne pytanie za %u min", "Next question in %u min"},
    {"Jednotka není aktivována", "Urządzenie nie jest aktywowane", "Unit is not activated"},
    {"Jazyk: čeština", "Język: polski", "Language: English"},
    {"Dotaz krizovému štábu", "Pytanie do sztabu kryzysowego", "Ask the crisis centre"},
    {"dlouze: vybrat dotaz", "długo: wybierz pytanie", "long: choose a question"},
    {"krátce: další · dlouze: odeslat", "krótko: dalej · długo: wyślij", "short: next · long: send"},
    {"Zpět", "Wstecz", "Back"},
    {"Vydáno", "Wydano", "Issued"},
    {"Platí do", "Ważne do", "Valid until"},
    {"str.", "str.", "p."},
    {"Baterie je vybitá, nové zprávy nepřijdou. Dejte panel na slunce.", "Bateria jest rozładowana, nowe wiadomości nie dotrą. Wystaw panel na słońce.",
     "The battery is empty, no new messages will arrive. Put the panel in the sun."},
    {"Jednotka je vypnutá, nové zprávy nepřijdou.", "Urządzenie jest wyłączone, nowe wiadomości nie dotrą.", "The unit is switched off, no new messages will arrive."},
    {"Dotaz dorazil štábu", "Pytanie dotarło do sztabu", "Question reached the centre"},
    {"krátce: další · dlouze: vybrat", "krótko: dalej · długo: wybierz", "short: next · long: choose"},
    {"Přečteno? Stiskněte tlačítko.", "Przeczytane? Naciśnij przycisk.", "Read it? Press the button."},
    {"potvrzeno", "potwierdzono", "confirmed"},
    {"potvrzeno, štáb ví", "potwierdzono, sztab wie", "confirmed, centre knows"},
    {"Hlášení štábu", "Raport dla sztabu", "Report to the centre"},
    {"Jednotka asi jednou denně, a když dorazí výstraha, posílá krizovému štábu šifrované hlášení: verzi firmwaru, stav baterie, přijaté výstrahy "
     "a jestli je někdo potvrdil, sílu signálu, restarty a chyby. Polohu neposílá. Hlášení přečte jen štáb a jen štáb ho může vypnout.",
     "Mniej więcej raz dziennie, a także po nadejściu alertu, urządzenie wysyła do sztabu kryzysowego zaszyfrowany raport: wersję oprogramowania, "
     "stan baterii, odebrane alerty i czy ktoś je potwierdził, siłę sygnału, restarty i błędy. Nie wysyła położenia. Raport przeczyta tylko sztab "
     "i tylko sztab może go wyłączyć.",
     "About once a day, and when an alert arrives, the unit sends the crisis centre an encrypted report: firmware version, battery level, the alerts "
     "received and whether somebody has confirmed them, signal strength, restarts and errors. It does not send its location. Only the crisis centre "
     "can read the report or switch it off."},
    {"Tato jednotka štábu nic nehlásí.", "To urządzenie nie wysyła raportów do sztabu.", "This unit sends no reports to the crisis centre."},
    {"Od zapnutí zatím žádné hlášení štábu.", "Od włączenia nie wysłano jeszcze raportu do sztabu.", "No report to the centre since the unit was switched on."},
    {"Poslední hlášení štábu před %u %s", "Ostatni raport dla sztabu %u %s temu", "Last report to the centre %u %s ago"},
    {", přijato.", ", odebrany.", ", received."},
    {", zatím nepotvrzeno.", ", jeszcze niepotwierdzony.", ", not confirmed yet."},
    {" Další za %u %s.", " Następny za %u %s.", " Next one in %u %s."},
};

static constexpr size_t kOffered = kQuestionCategories - kFirstQuestionCategory + 1;
static const char *const kCatLabel[kOffered][kUiLangs] = {
    {"Voda a jídlo", "Woda i żywność", "Water and food"},
    {"Elektřina a teplo", "Prąd i ogrzewanie", "Power and heating"},
    {"Evakuace a úkryt", "Ewakuacja i schronienie", "Evacuation and shelter"},
    {"Jiný dotaz", "Inne pytanie", "Other question"},
};
static const char *const kCatQuestion[kOffered][kUiLangs] = {
    {"Kde je pitná voda a jídlo?", "Gdzie jest woda pitna i żywność?", "Where can I get drinking water and food?"},
    {"Kdy bude obnovena elektřina a kde se lze ohřát?", "Kiedy wróci prąd i gdzie można się ogrzać?", "When will power be back and where can I get warm?"},
    {"Mám se evakuovat? Kde je úkryt?", "Czy mam się ewakuować? Gdzie jest schronienie?", "Should I evacuate? Where is the shelter?"},
    {"Mám jiný dotaz. Kde dostanu informace?", "Mam inne pytanie. Gdzie uzyskam informacje?", "I have another question. Where can I get information?"},
};

static size_t langIndex(const char *lang)
{
    for (size_t i = 0; i < kUiLangs; i++)
        if (lang && strncmp(lang, kUiLangCodes[i], 3) == 0)
            return i;
    return 2;
}

const char *uiText(Ui id, const char *lang) { return kUi[(size_t)id][langIndex(lang)]; }

static bool offered(uint8_t c) { return c >= kFirstQuestionCategory && c <= kQuestionCategories; }
const char *categoryLabel(uint8_t c, const char *lang) { return offered(c) ? kCatLabel[c - kFirstQuestionCategory][langIndex(lang)] : ""; }
const char *categoryQuestion(uint8_t c, const char *lang) { return offered(c) ? kCatQuestion[c - kFirstQuestionCategory][langIndex(lang)] : ""; }

const char *nextUiLang(const char *lang) { return kUiLangCodes[(langIndex(lang) + 1) % kUiLangs]; }

Chosen chooseText(const Alert &a, const char *display_lang)
{
    Chosen c{{}, {}, false};
    const LangText *orig = nullptr;
    for (size_t i = 0; i < a.n_texts; i++) {
        if (a.texts[i].lang.equals(display_lang)) {
            c.text = a.texts[i].text;
            c.lang = a.texts[i].lang;
            return c;
        }
        if (a.texts[i].lang.equals(a.original_lang))
            orig = &a.texts[i];
    }
    if (!orig && a.n_texts)
        orig = &a.texts[0];
    if (orig) {
        c.text = orig->text;
        c.lang = orig->lang;
        c.is_fallback = true;
    }
    return c;
}

ChosenFaq chooseFaq(const Faq &f, const char *display_lang)
{
    ChosenFaq c{{}, {}, {}, false};
    for (size_t i = 0; i < f.n_entries; i++)
        if (f.entries[i].lang.equals(display_lang)) {
            c.question = f.entries[i].question;
            c.answer = f.entries[i].answer;
            c.lang = f.entries[i].lang;
            return c;
        }
    if (f.n_entries) { // FAQ has no "original" marker: the authority puts the original first
        c.question = f.entries[0].question;
        c.answer = f.entries[0].answer;
        c.lang = f.entries[0].lang;
        c.is_fallback = true;
    }
    return c;
}

size_t originalNote(const char *display_lang, Str original_lang, char *out, size_t cap)
{
    char code[4] = {0};
    for (size_t i = 0; i < original_lang.size && i < 3; i++)
        code[i] = (char)(original_lang.data[i] - 'a' + 'A');
    int n = snprintf(out, cap, uiText(Ui::OriginalNote, display_lang), code);
    return n < 0 ? 0 : ((size_t)n >= cap ? cap - 1 : (size_t)n);
}

// Days since 1970-01-01 of a Gregorian date, and back (Howard Hinnant's algorithms, years >= 1970).
static uint32_t daysFromCivil(uint32_t y, uint32_t m, uint32_t d)
{
    y -= m <= 2;
    const uint32_t era = y / 400, yoe = y - era * 400;
    const uint32_t doy = (153 * (m > 2 ? m - 3 : m + 9) + 2) / 5 + d - 1;
    return era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468;
}
static void civilFromDays(uint32_t days, uint32_t &y, uint32_t &m, uint32_t &d)
{
    days += 719468;
    const uint32_t era = days / 146097, doe = days - era * 146097;
    const uint32_t yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    const uint32_t doy = doe - (365 * yoe + yoe / 4 - yoe / 100), mp = (5 * doy + 2) / 153;
    d = doy - (153 * mp + 2) / 5 + 1;
    m = mp < 10 ? mp + 3 : mp - 9;
    y = yoe + era * 400 + (m <= 2);
}
// 01:00 UTC on the last Sunday of a month with 31 days: when summer time starts (March) and ends (October).
static uint32_t lastSunday(uint32_t year, uint32_t month)
{
    const uint32_t last = daysFromCivil(year, month, 31);
    return (last - (last + 4) % 7) * 86400 + 3600; // day 0 was a Thursday
}

size_t timeNote(Ui what, const char *display_lang, uint32_t t, char *out, size_t cap)
{
    uint32_t y, m, d;
    civilFromDays(t / 86400, y, m, d);
    const bool summer = t >= lastSunday(y, 3) && t < lastSunday(y, 10);
    const uint32_t local = t + (summer ? 7200 : 3600);
    civilFromDays(local / 86400, y, m, d);
    int n = snprintf(out, cap, "%s %u.%u.%u %u:%02u", uiText(what, display_lang), (unsigned)d, (unsigned)m, (unsigned)y,
                     (unsigned)(local % 86400 / 3600), (unsigned)(local % 3600 / 60));
    return n < 0 ? 0 : ((size_t)n >= cap ? cap - 1 : (size_t)n);
}

size_t reportNote(const char *lang, uint32_t sent_ago_s, bool received, uint32_t next_s, char *out, size_t cap)
{
    size_t n = 0;
    auto add = [&](Ui id, uint32_t seconds) {
        const bool hours = seconds >= 7200;
        const uint32_t count = hours ? (seconds + 1800) / 3600 : seconds < 90 ? 1 : (seconds + 30) / 60; // never "in 0 min"
        const int k = snprintf(out + n, cap - n, uiText(id, lang), (unsigned)count, hours ? "h" : "min");
        n = k < 0 ? n : n + (size_t)k < cap ? n + (size_t)k : cap - 1;
    };
    if (sent_ago_s == 0xffffffff)
        add(Ui::ReportNone, 0);
    else {
        add(Ui::ReportLast, sent_ago_s);
        add(received ? Ui::ReportReceived : Ui::ReportUnconfirmed, 0);
    }
    if (next_s != 0xffffffff)
        add(Ui::ReportNext, next_s);
    return n;
}
} // namespace hl
