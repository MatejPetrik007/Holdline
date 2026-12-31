// SPDX-License-Identifier: GPL-3.0-only
#include "hl_unit.h"
#include "hl_crypto.h"
#include <new>
#include <stdio.h>

namespace hl
{
namespace
{
constexpr size_t kMaxBundle = 20 * 1024;
constexpr uint8_t kFmt = 1;
constexpr uint32_t kRepeatAfterS[] = {600, 3600}; // 2nd and 3rd transmission of a question
constexpr uint8_t kMaxTransmissions = 3;
constexpr uint32_t kSaveClockEveryS = 6 * 3600;

void alertName(size_t i, char out[12]) { snprintf(out, 12, "alert%u", (unsigned)(i % 10)); }
void faqName(size_t i, char out[12]) { snprintf(out, 12, "faq%02u", (unsigned)(i % 100)); }
void keysName(uint32_t root_id, char out[16]) { snprintf(out, 16, "keys%u", (unsigned)root_id); }

// The counters of questions and reports are AES-GCM nonces and must never repeat for a key. When the last value of one
// is lost, it goes on from a random place, far above anything a unit can have counted to. 0: there is no randomness.
uint32_t afterLoss()
{
    uint8_t r[4];
    return randomBytes(r, sizeof(r)) ? (rd32(r) & 0x7fffffffu) | 0x01000000u : 0;
}
// A message that did not verify or could not be used, as opposed to one that this unit does not need.
bool refusal(Result r)
{
    return r == Result::Malformed || r == Result::UnknownKey || r == Result::BadSignature || r == Result::KeyNotValid || r == Result::Expired ||
           r == Result::NotAuthorized || r == Result::Storage || r == Result::Internal;
}
} // namespace

Unit::Unit(Storage &storage, Platform &platform, Listener &listener)
    : storage_(storage), platform_(platform), listener_(listener), relay_(trust_)
{
}

// ------------------------------------------------------------------ time
uint32_t Unit::signedTime()
{
    uint32_t newest = 0;
    for (auto &m : marks_)
        if (carried(m) > newest)
            newest = carried(m);
    return newest;
}

uint32_t Unit::now()
{
    uint32_t est = signedTime(), rtc = platform_.rtcSeconds();
    return rtc > est ? rtc : est;
}

void Unit::advanceTime(uint32_t t, const Header *signer)
{
    TimeMark *m = &marks_[0];
    if (signer) { // the entry of this key, else the one with the oldest time
        m = &marks_[1];
        for (size_t i = 1; i < kTimeMarks; i++) {
            TimeMark &k = marks_[i];
            if (k.time && k.key_id == signer->key_id && k.epoch == signer->epoch) {
                m = &k;
                break;
            }
            if (carried(k) < carried(*m))
                m = &k;
        }
    }
    if (t <= carried(*m))
        return;
    m->time = t;
    m->uptime = platform_.uptimeSeconds();
    m->key_id = signer ? signer->key_id : 0;
    m->epoch = signer ? signer->epoch : 0;
    state_dirty_ = true;
}

// A stolen key can date its messages as late as the key is valid, and every alert issued before that
// would then count as expired. When the key is no longer listed, the time it has set goes with it.
void Unit::dropTimeOfRevokedKeys()
{
    const uint32_t before = signedTime();
    const KeyEntry *c[1];
    for (size_t i = 1; i < kTimeMarks; i++)
        if (marks_[i].time && trust_.findKeys(marks_[i].key_id, marks_[i].epoch, c, 1) == 0) {
            marks_[i] = TimeMark();
            state_dirty_ = true;
        }
    if (signedTime() == before)
        return;
    // The clock went back. Alerts it had refused as expired get another chance when they are repeated,
    // and questions asked meanwhile count as asked just now.
    for (auto &s : seen_)
        if (s.expired)
            s = Seen();
    limiter_.restore(limiter_.history(), now());
}

void Unit::dropAlertsOfRevokedKeys()
{
    for (size_t i = 0; i < kAlertSlots; i++) {
        const KeyEntry *c[1];
        if (alerts_[i].used && trust_.findKeys(alerts_[i].info.key_id, alerts_[i].epoch, c, 1) == 0) {
            char name[12];
            alertName(i, name);
            storage_.remove(name);
            uint32_t id = alerts_[i].info.msg_id;
            alerts_[i] = AlertSlot();
            listener_.onAlertCancelled(id);
        }
    }
}

// ------------------------------------------------------------------ persistence
void Unit::saveConfig()
{
    uint8_t b[2 + 4 + 32 + 4];
    b[0] = kFmt;
    b[1] = (uint8_t)((cfg_.locked ? 1 : 0) | (cfg_.has_key ? 2 : 0));
    wr32(b + 2, cfg_.unit_id);
    memcpy(b + 6, cfg_.unit_key, 32);
    memcpy(b + 38, cfg_.lang, 4);
    storage_.write("unit", Bytes(b, sizeof(b)));
    wipe(b, sizeof(b));
}

void Unit::loadConfig()
{
    uint8_t b[2 + 4 + 32 + 4];
    size_t n = 0;
    if (!storage_.read("unit", b, sizeof(b), n) || n != sizeof(b) || b[0] != kFmt)
        return;
    cfg_.locked = b[1] & 1;
    cfg_.has_key = b[1] & 2;
    cfg_.unit_id = rd32(b + 2);
    memcpy(cfg_.unit_key, b + 6, 32);
    memcpy(cfg_.lang, b + 38, 4);
    cfg_.lang[3] = 0;
    if (!langValid(Str{cfg_.lang, strlen(cfg_.lang)}))
        strcpy(cfg_.lang, "en");
    wipe(b, sizeof(b));
}

bool Unit::saveState()
{
    // Persist the current estimates, so that the clock does not fall back across a reboot. The file
    // "state" is the one of earlier versions, with one time for all; "time" says whose it is.
    uint8_t t[1 + kTimeMarks * 10];
    t[0] = kFmt;
    for (size_t i = 0; i < kTimeMarks; i++) {
        wr16(t + 1 + i * 10, marks_[i].key_id);
        wr32(t + 3 + i * 10, marks_[i].epoch);
        wr32(t + 7 + i * 10, carried(marks_[i]));
    }
    const bool time_saved = storage_.write("time", Bytes(t, sizeof(t)));
    clock_saved_ = platform_.uptimeSeconds();
    if (time_saved)
        platform_.clockSaved();
    uint8_t b[1 + 4 + 4 + 16 * 6 + QuestionLimiter::kHistory * 4];
    b[0] = kFmt;
    wr32(b + 1, signedTime());
    wr32(b + 5, reserved_question_id_);
    uint8_t *p = b + 9;
    for (auto &c : cancelled_) {
        wr16(p, c.key_id);
        wr32(p + 2, c.msg_id);
        p += 6;
    }
    for (size_t i = 0; i < QuestionLimiter::kHistory; i++, p += 4)
        wr32(p, limiter_.history()[i]);
    if (!storage_.write("state", Bytes(b, sizeof(b))))
        return false;
    state_dirty_ = !time_saved;
    return true;
}

bool Unit::loadState()
{
    size_t n = 0;
    uint8_t t[1 + kTimeMarks * 10];
    const bool have_time = storage_.read("time", t, sizeof(t), n) && n == sizeof(t) && t[0] == kFmt;
    const uint32_t since = platform_.secondsSinceClockSaved(); // the same for every signer, so a revoked key still takes only its own time with it
    for (size_t i = 0; have_time && i < kTimeMarks; i++) {
        marks_[i].key_id = rd16(t + 1 + i * 10);
        marks_[i].epoch = rd32(t + 3 + i * 10);
        marks_[i].time = rd32(t + 7 + i * 10);
        if (marks_[i].time)
            marks_[i].time += since;
        marks_[i].uptime = platform_.uptimeSeconds();
    }
    uint8_t b[1 + 4 + 4 + 16 * 6 + QuestionLimiter::kHistory * 4];
    if (!storage_.read("state", b, sizeof(b), n) || n != sizeof(b) || b[0] != kFmt)
        return false;
    if (!have_time) // written by an earlier version
        advanceTime(rd32(b + 1));
    reserved_question_id_ = rd32(b + 5);
    const uint8_t *p = b + 9;
    for (auto &c : cancelled_) {
        c.key_id = rd16(p);
        c.msg_id = rd32(p + 2);
        p += 6;
    }
    uint32_t times[QuestionLimiter::kHistory];
    for (size_t i = 0; i < QuestionLimiter::kHistory; i++, p += 4)
        times[i] = rd32(p);
    limiter_.restore(times, now());
    return true;
}

static constexpr size_t kQuestionRec = 4 + 1 + 4 + 4 + 4 + 4 + 1 + 1 + kMaxPayload;

void Unit::saveQuestions()
{
    uint8_t *b = new (std::nothrow) uint8_t[1 + kQuestionSlots * kQuestionRec];
    if (!b)
        return;
    b[0] = kFmt;
    uint8_t *p = b + 1;
    for (auto &q : questions_) {
        wr32(p, q.info.question_id);
        p[4] = (uint8_t)q.info.state;
        wr32(p + 5, q.info.asked_at);
        wr32(p + 9, q.info.faq_id);
        wr32(p + 13, q.ref);
        wr32(p + 17, q.last_tx);
        p[21] = q.tx_count;
        p[22] = q.len;
        memcpy(p + 23, q.packet, kMaxPayload);
        p += kQuestionRec;
    }
    storage_.write("quest", Bytes(b, 1 + kQuestionSlots * kQuestionRec));
    delete[] b;
}

void Unit::loadQuestions()
{
    const size_t total = 1 + kQuestionSlots * kQuestionRec;
    uint8_t *b = new (std::nothrow) uint8_t[total];
    size_t n = 0;
    if (b && storage_.read("quest", b, total, n) && n == total && b[0] == kFmt) {
        const uint8_t *p = b + 1;
        for (auto &q : questions_) {
            q.info.question_id = rd32(p);
            q.info.state = p[4] <= (uint8_t)QuestionState::Arrived ? (QuestionState)p[4] : QuestionState::Empty;
            q.info.asked_at = rd32(p + 5);
            q.info.faq_id = rd32(p + 9);
            q.ref = rd32(p + 13);
            q.last_tx = 0; // uptime-based; a reboot makes repeats due again
            q.tx_count = p[21];
            q.len = p[22];
            if (q.len == 0 || q.len > kMaxPayload) { // damaged in flash: sending it would read past the packet
                q.len = 0;
                if (q.info.state != QuestionState::Answered)
                    q.info.state = QuestionState::Empty;
            }
            memcpy(q.packet, p + 23, kMaxPayload);
            p += kQuestionRec;
        }
    }
    delete[] b;
}

bool Unit::saveReport()
{
    uint8_t b[1 + 4 + 4 + 2 + 1 + kAlertSlots * 6];
    b[0] = kFmt;
    wr32(b + 1, reserved_report_id_);
    wr32(b + 5, reported_version_);
    wr16(b + 9, starts_);
    b[11] = crashes_;
    for (size_t i = 0; i < kAlertSlots; i++) {
        uint8_t *p = b + 12 + i * 6;
        wr32(p, alerts_[i].info.msg_id);
        p[4] = alerts_[i].info.state;
        p[5] = alerts_[i].info.known;
    }
    return storage_.write("report", Bytes(b, sizeof(b)));
}

bool Unit::loadReport() // after the alerts
{
    uint8_t b[1 + 4 + 4 + 2 + 1 + kAlertSlots * 6];
    size_t n = 0;
    if (!storage_.read("report", b, sizeof(b), n) || n != sizeof(b) || b[0] != kFmt)
        return false;
    reserved_report_id_ = rd32(b + 1);
    reported_version_ = rd32(b + 5);
    starts_ = rd16(b + 9);
    crashes_ = b[11];
    for (size_t i = 0; i < kAlertSlots; i++) {
        const uint8_t *p = b + 12 + i * 6;
        if (alerts_[i].used && alerts_[i].info.msg_id == rd32(p)) {
            alerts_[i].info.state |= p[4];
            alerts_[i].info.known = p[5];
        }
    }
    return true;
}

bool Unit::writeSealed(const char *name, const Header &h, Bytes message)
{
    uint8_t *b = new (std::nothrow) uint8_t[kHeaderLen + message.size];
    if (!b)
        return false;
    Header hh = h;
    hh.part = 0;
    writeHeader(hh, b);
    memcpy(b + kHeaderLen, message.data, message.size);
    bool ok = storage_.write(name, Bytes(b, kHeaderLen + message.size));
    delete[] b;
    return ok;
}

// ------------------------------------------------------------------ boot
void Unit::begin(const RootKey *pinned, size_t n_pinned)
{
    for (size_t i = 0; i < n_pinned && i < kMaxRoots; i++)
        if (trust_.addRoot(pinned[i]))
            pinned_ids_[n_pinned_++] = pinned[i].root_id;
    loadConfig();
    if ((!loadState() || reserved_question_id_ == 0) && cfg_.has_key)
        reserved_question_id_ = afterLoss(); // 0: ask() refuses
    next_question_id_ = reserved_question_id_;

    uint8_t *big = new (std::nothrow) uint8_t[kMaxBundle];
    if (!big)
        return;
    size_t n = 0;
    if (storage_.read("bundle", big, kMaxBundle, n))
        applyBundle(Bytes(big, n), true);
    // Bulletins received by radio may be newer than the ones inside the bundle.
    uint32_t ids[kMaxRoots];
    size_t nIds = 0;
    for (uint32_t id = 1; id <= 0xffff && nIds < trust_.rootCount(); id++)
        if (trust_.root(id))
            ids[nIds++] = id;
    for (size_t i = 0; i < nIds; i++) {
        char name[16];
        keysName(ids[i], name);
        Header h;
        Bytes m;
        if (storage_.read(name, big, kMaxBundle, n) && unseal(Bytes(big, n), h, m))
            trust_.installKeys(h, m);
    }
    advanceTime(trust_.newestIssuedAt());
    dropTimeOfRevokedKeys();

    // Stored alerts are verified again: a key revoked since then takes its alerts with it.
    for (size_t i = 0; i < kAlertSlots; i++) {
        char name[12];
        alertName(i, name);
        Header h;
        Bytes m;
        if (!storage_.read(name, big, kMaxBundle, n))
            continue;
        load_slot_ = (int)i;
        if (!unseal(Bytes(big, n), h, m) || handleMessage(h, m, true) != Result::Ok)
            storage_.remove(name);
    }
    load_slot_ = -1;

    // The FAQ index is rebuilt from the stored entries themselves, so that a power cut or a
    // failed write can never leave an entry filed under another entry's id.
    for (size_t i = 0; i < kFaqCapacity; i++) {
        char name[12];
        faqName(i, name);
        Header h;
        Bytes m;
        Faq f;
        if (!storage_.read(name, big, kMaxBundle, n) || !unseal(Bytes(big, n), h, m) || m.size <= kEdSigLen ||
            !decodeFaq(Bytes(m.data, m.size - kEdSigLen), f))
            continue;
        faq_[i].faq_id = f.faq_id;
        faq_[i].published_at = f.published_at;
        n_faq_ = i + 1;
    }
    loadQuestions();
    limiter_.configure(cfg_.q_min_interval, cfg_.q_max_per_day);
    delete[] big;

    if ((!loadReport() || reserved_report_id_ == 0) && cfg_.has_key)
        reserved_report_id_ = afterLoss();
    next_report_id_ = reserved_report_id_;
    if (cfg_.locked) {
        Health health;
        platform_.health(health);
        starts_++;
        crashes_ += health.restart == RestartReason::Crash;
        saveReport();
    }
    startReports();
}

void Unit::tick()
{
    reasm_.expire(platform_.uptimeSeconds());
    // Also without news, so that a unit that loses power does not wake up in the past and show old alerts again.
    if (state_dirty_ || (signedTime() && platform_.uptimeSeconds() - clock_saved_ >= kSaveClockEveryS))
        saveState();
}

// ------------------------------------------------------------------ radio
bool Unit::shouldRelay(Bytes payload, uint32_t from, uint32_t to, bool to_broadcast)
{
    return relay_.decide(payload, from, to, to_broadcast, platform_.uptimeSeconds()) == RelayPolicy::Decision::Relay;
}

bool Unit::mayRelay(Bytes payload, uint32_t from, uint32_t to, bool to_broadcast, uint8_t air_time_used)
{
    if (!relay_.permitted(payload, to, to_broadcast))
        return false;
    if (to_broadcast && verified_.take(payload, platform_.uptimeSeconds()))
        return true;
    const uint8_t type = payload.data[1];
    return air_time_used <= (type == kStatus || type == kReceipt ? kAirTimeForReports : kAirTimeForOthers) && shouldRelay(payload, from, to, to_broadcast);
}

bool Unit::wasSeen(const Header &h) const
{
    for (auto &s : seen_)
        if (s.type == h.type && s.msg_id == h.msg_id && s.key_id == h.key_id)
            return true;
    return false;
}

void Unit::markSeen(const Header &h, bool expired)
{
    seen_[seen_next_] = Seen{h.type, h.key_id, h.msg_id, expired};
    seen_next_ = (seen_next_ + 1) % (sizeof(seen_) / sizeof(seen_[0]));
}

bool Unit::isCancelled(uint16_t key_id, uint32_t msg_id) const
{
    for (auto &c : cancelled_)
        if (c.key_id == key_id && c.msg_id == msg_id && key_id != 0)
            return true;
    return false;
}

Result Unit::onPacket(Bytes payload)
{
    Header h;
    if (!parseHeader(payload, h) || payload.size > kMaxPayload)
        return Result::Malformed;
    if (h.type == kReceipt)
        return handleReceipt(h, payload.from(kHeaderLen));
    if (h.type != kAlert && h.type != kFaq && h.type != kCancel && h.type != kKeys)
        return Result::Unsupported; // a unit never processes QUESTION and STATUS, and BUNDLE is wired-only
    if (h.type == kKeys) {
        if (!trust_.root(h.key_id))
            return Result::UnknownKey;
        uint32_t have = trust_.serial(h.key_id);
        if (have && h.epoch <= have) // do not even buffer 17 parts of a bulletin we already have
            return h.epoch == have ? Result::Duplicate : Result::Rollback;
    } else if (wasSeen(h))
        return Result::Duplicate;

    int slot;
    switch (reasm_.add(h, payload.from(kHeaderLen), platform_.uptimeSeconds(), slot)) {
    case Reassembler::Add::Rejected:
        return Result::Malformed;
    case Reassembler::Add::Duplicate:
        return Result::Duplicate;
    case Reassembler::Add::Stored:
        return Result::Incomplete;
    case Reassembler::Add::Complete:
        break;
    }
    Header mh = h;
    mh.part = 0;
    Result result = Result::BadSignature;
    size_t tries = reasm_.tries(slot), n = 0;
    for (size_t i = 0; i < tries; i++) {
        if (!reasm_.assemble(slot, i, msg_, sizeof(msg_), n))
            break;
        result = handleMessage(mh, Bytes(msg_, n), false);
        if (result != Result::BadSignature)
            break;
    }
    if (result == Result::Ok && (h.type == kAlert || h.type == kCancel))
        verified_.add(h, Bytes(msg_, n));
    if (refusal(result)) {
        refused_ += refused_ < 255;
        refused_why_ = (uint8_t)result;
    }
    if (result == Result::BadSignature)
        reasm_.failed(slot);
    else
        reasm_.release(slot);
    if (h.type != kKeys && result != Result::BadSignature && result != Result::UnknownKey && result != Result::Internal &&
        result != Result::Storage)
        markSeen(h, result == Result::Expired);
    return result;
}

Result Unit::onSealed(Bytes sealed)
{
    Header h;
    Bytes m;
    if (!unseal(sealed, h, m))
        return Result::Malformed;
    if (h.type == kBundle)
        return installBundle(sealed);
    if (h.type != kAlert && h.type != kFaq && h.type != kCancel && h.type != kKeys)
        return Result::Unsupported;
    return handleMessage(h, m, false);
}

Result Unit::handleMessage(const Header &h, Bytes message, bool from_storage)
{
    if (h.type == kKeys) {
        Result r = trust_.installKeys(h, message);
        if (r != Result::Ok)
            return r;
        if (!from_storage) {
            char name[16];
            keysName(h.key_id, name);
            writeSealed(name, h, message);
        }
        advanceTime(trust_.newestIssuedAt());
        dropTimeOfRevokedKeys();
        dropAlertsOfRevokedKeys();
        if (!from_storage)
            listener_.onKeysUpdated(h.key_id, h.epoch);
        return Result::Ok;
    }
    if (message.size > kMaxMessage)
        return Result::TooLarge;
    const KeyEntry *cands[kMaxRoots];
    size_t n = trust_.findKeys(h.key_id, h.epoch, cands, kMaxRoots);
    if (n == 0)
        return Result::UnknownKey;
    const KeyEntry *key = nullptr;
    Bytes body;
    for (size_t i = 0; i < n && !key; i++)
        if (verifyOperational(*cands[i], h, message, scratch_, sizeof(scratch_), body))
            key = cands[i];
    if (!key)
        return Result::BadSignature;
    switch (h.type) {
    case kAlert:
        return handleAlert(h, body, *key, message, from_storage);
    case kFaq:
        return handleFaq(h, body, *key, message, from_storage);
    case kCancel:
        return handleCancel(h, body, *key);
    default:
        return Result::Unsupported;
    }
}

// Which of two alerts gives up its place in flash first? An expired one, then the less severe, then the older.
bool Unit::expendable(const AlertInfo &a, const AlertInfo &b)
{
    if (expired(a) != expired(b))
        return expired(a);
    return a.severity != b.severity ? a.severity < b.severity : a.issued_at < b.issued_at;
}

Result Unit::handleAlert(const Header &h, Bytes body, const KeyEntry &key, Bytes message, bool from_storage)
{
    Alert a;
    if (!decodeAlert(body, a))
        return Result::Malformed;
    if (a.issued_at < key.valid_from || a.issued_at > key.valid_to)
        return Result::KeyNotValid;
    if (a.expires_at - a.issued_at > kMaxAlertLifetimeS)
        return Result::Malformed;
    // Only a key that may alert this region may also move this unit's clock.
    if (!scopeCovers(key, cfg_.regions, cfg_.n_regions))
        return Result::OutOfScope;
    advanceTime(a.issued_at, &h);
    if (isCancelled(h.key_id, h.msg_id))
        return Result::Duplicate;
    for (auto &s : alerts_)
        if (s.used && s.info.msg_id == h.msg_id && s.info.key_id == h.key_id)
            return Result::Duplicate;
    if (!from_storage && now() >= a.expires_at)
        return Result::Expired;

    AlertInfo info;
    info.msg_id = h.msg_id;
    info.key_id = h.key_id;
    info.severity = a.severity;
    info.issued_at = a.issued_at;
    info.expires_at = a.expires_at;
    info.state = kAlertReceived;

    int slot = load_slot_;
    if (slot < 0) {
        int victim = 0;
        bool newest = true;
        for (int i = 0; i < (int)kAlertSlots; i++) {
            if (!alerts_[i].used) {
                slot = i;
                break;
            }
            if (expendable(alerts_[i].info, alerts_[victim].info))
                victim = i;
            newest &= info.issued_at > alerts_[i].info.issued_at;
        }
        if (slot < 0) {
            // A new alert is always shown. One that arrives late must matter more than what it would replace.
            if (!newest && expendable(info, alerts_[victim].info))
                return Result::Duplicate;
            slot = victim;
        }
        char name[12];
        alertName((size_t)slot, name);
        if (!writeSealed(name, h, message))
            return Result::Storage;
    }
    AlertSlot &s = alerts_[slot];
    s.used = true;
    s.epoch = h.epoch;
    s.info = info;
    s.report_window = a.report_window_s;
    if (!from_storage) {
        saveState();
        saveReport();
        schedule_.alert(platform_.uptimeSeconds(), s.report_window);
        listener_.onAlert(h.msg_id);
    }
    return Result::Ok;
}

Result Unit::handleCancel(const Header &h, Bytes body, const KeyEntry &key)
{
    Cancel c;
    if (!decodeCancel(body, c))
        return Result::Malformed;
    if (c.issued_at < key.valid_from || c.issued_at > key.valid_to)
        return Result::KeyNotValid;
    const bool in_scope = scopeCovers(key, cfg_.regions, cfg_.n_regions);
    if (in_scope)
        advanceTime(c.issued_at, &h);
    int found = -1;
    for (int i = 0; i < (int)kAlertSlots; i++)
        if (alerts_[i].used && alerts_[i].info.msg_id == c.cancels_msg_id) {
            // Only the crisis centre that issued an alert may cancel it.
            if (alerts_[i].info.key_id != h.key_id)
                return Result::NotAuthorized;
            found = i;
        }
    if (!in_scope && found < 0)
        return Result::OutOfScope; // its alerts are not shown here either
    if (!isCancelled(h.key_id, c.cancels_msg_id)) {
        cancelled_[cancelled_next_].key_id = h.key_id;
        cancelled_[cancelled_next_].msg_id = c.cancels_msg_id;
        cancelled_next_ = (cancelled_next_ + 1) % (sizeof(cancelled_) / sizeof(cancelled_[0]));
    }
    if (found >= 0) {
        char name[12];
        alertName((size_t)found, name);
        storage_.remove(name);
        alerts_[found] = AlertSlot();
    }
    saveState();
    if (found >= 0)
        listener_.onAlertCancelled(c.cancels_msg_id);
    return Result::Ok;
}

Result Unit::handleFaq(const Header &h, Bytes body, const KeyEntry &key, Bytes message, bool from_storage)
{
    Faq f;
    if (!decodeFaq(body, f))
        return Result::Malformed;
    if (f.published_at < key.valid_from || f.published_at > key.valid_to)
        return Result::KeyNotValid;
    const bool in_scope = scopeCovers(key, cfg_.regions, cfg_.n_regions);
    if (in_scope)
        advanceTime(f.published_at, &h);
    // An FAQ entry never expires, so an old key must not be able to add entries for ever.
    if (!from_storage && now() > key.valid_to + kKeyGraceS)
        return Result::KeyNotValid;
    if (!in_scope)
        return Result::OutOfScope;

    size_t idx = n_faq_;
    for (size_t i = 0; i < n_faq_; i++)
        if (faq_[i].faq_id == f.faq_id) {
            if (faq_[i].published_at >= f.published_at)
                return Result::Duplicate;
            idx = i;
        }
    if (idx == n_faq_) {
        if (n_faq_ == kFaqCapacity) {
            idx = 0;
            for (size_t i = 1; i < n_faq_; i++)
                if (faq_[i].published_at < faq_[idx].published_at)
                    idx = i;
            if (faq_[idx].published_at >= f.published_at)
                return Result::Duplicate;
        }
    }
    char name[12];
    faqName(idx, name);
    if (!writeSealed(name, h, message))
        return Result::Storage;
    if (idx == n_faq_)
        n_faq_++;
    faq_[idx].faq_id = f.faq_id;
    faq_[idx].published_at = f.published_at;

    uint32_t answered = 0;
    if (f.answers_question_ref != 0)
        for (auto &q : questions_)
            if (q.info.state != QuestionState::Empty && q.info.state != QuestionState::Answered && q.ref == f.answers_question_ref) {
                q.info.state = QuestionState::Answered;
                q.info.faq_id = f.faq_id;
                answered = q.info.question_id;
            }
    if (answered)
        saveQuestions();
    listener_.onFaq(f.faq_id, answered);
    return Result::Ok;
}

// ------------------------------------------------------------------ display access
size_t Unit::alertCount() const
{
    size_t n = 0;
    for (auto &s : alerts_)
        n += s.used;
    return n;
}

bool Unit::expired(const AlertInfo &a)
{
    const uint32_t t = now(); // 0: no idea what time it is
    return t != 0 && t >= a.expires_at;
}

int Unit::validSlot(size_t index)
{
    for (int i = 0; i < (int)kAlertSlots; i++) {
        const AlertInfo &a = alerts_[i].info;
        if (!alerts_[i].used || expired(a))
            continue;
        size_t newer = 0;
        for (int k = 0; k < (int)kAlertSlots; k++) {
            const AlertInfo &b = alerts_[k].info;
            if (alerts_[k].used && !expired(b) && (b.issued_at > a.issued_at || (b.issued_at == a.issued_at && k > i)))
                newer++;
        }
        if (newer == index)
            return i;
    }
    return -1;
}

size_t Unit::validAlerts()
{
    size_t n = 0;
    while (validSlot(n) >= 0)
        n++;
    return n;
}

bool Unit::alertInfo(size_t index, AlertInfo &info)
{
    const int i = validSlot(index);
    if (i >= 0)
        info = alerts_[i].info;
    return i >= 0;
}

bool Unit::alertAt(size_t index, AlertInfo &info, Alert &view, uint8_t *buf, size_t cap)
{
    for (int i; (i = validSlot(index)) >= 0; index++) {
        const AlertSlot &s = alerts_[i];
        char name[12];
        alertName((size_t)i, name);
        size_t n;
        Header h;
        Bytes m, body;
        if (!storage_.read(name, buf, cap, n) || !unseal(Bytes(buf, n), h, m) || h.type != kAlert || h.msg_id != s.info.msg_id ||
            h.key_id != s.info.key_id || h.epoch != s.epoch || m.size > kMaxMessage)
            continue;
        const KeyEntry *cands[kMaxRoots];
        size_t n_cands = trust_.findKeys(h.key_id, h.epoch, cands, kMaxRoots);
        bool authentic = false;
        for (size_t k = 0; k < n_cands && !authentic; k++)
            authentic = verifyOperational(*cands[k], h, m, scratch_, sizeof(scratch_), body);
        if (!authentic || !decodeAlert(body, view))
            continue;
        info = s.info;
        return true;
    }
    return false;
}

bool Unit::confirmAlert(uint32_t msg_id, bool in_app)
{
    for (auto &s : alerts_) {
        if (!s.used || s.info.msg_id != msg_id || expired(s.info))
            continue;
        const uint8_t state = s.info.state | (in_app ? kAlertConfirmedInApp : kAlertConfirmed);
        if (state != s.info.state) {
            s.info.state = state;
            saveReport();
        }
        return true;
    }
    return false;
}

bool Unit::faqAt(size_t index, Faq &view, uint8_t *buf, size_t cap)
{
    if (index >= n_faq_)
        return false;
    // Select the index-th newest entry (n <= 50, so a quadratic scan is fine).
    size_t pick = 0;
    for (size_t i = 0; i < n_faq_; i++) {
        size_t newer = 0;
        for (size_t j = 0; j < n_faq_; j++)
            if (faq_[j].published_at > faq_[i].published_at || (faq_[j].published_at == faq_[i].published_at && j < i))
                newer++;
        if (newer == index)
            pick = i;
    }
    char name[12];
    faqName(pick, name);
    size_t n;
    Header h;
    Bytes m;
    return storage_.read(name, buf, cap, n) && unseal(Bytes(buf, n), h, m) && m.size > kEdSigLen &&
           decodeFaq(Bytes(m.data, m.size - kEdSigLen), view);
}

// ------------------------------------------------------------------ questions
Result Unit::ask(Str text, uint8_t category, uint8_t battery, uint32_t &question_id, uint32_t &wait_s)
{
    wait_s = 0;
    if (!cfg_.locked || !cfg_.has_key)
        return Result::NotProvisioned;
    if (cfg_.router)
        return Result::NotAuthorized;
    if (text.size == 0 || text.size > kQuestionTextMax || !utf8Valid(text.data, text.size))
        return Result::Malformed;
    uint32_t t = now();
    wait_s = limiter_.waitSeconds(t);
    if (wait_s)
        return Result::RateLimited;

    Question *slot = nullptr;
    for (auto &q : questions_)
        if (q.info.state == QuestionState::Empty) {
            slot = &q;
            break;
        }
    if (!slot)
        for (auto &q : questions_) // reuse the oldest answered one, else the oldest of all
            if (q.info.state == QuestionState::Answered && (!slot || q.info.asked_at < slot->info.asked_at))
                slot = &q;
    if (!slot)
        for (auto &q : questions_)
            if (!slot || q.info.asked_at < slot->info.asked_at)
                slot = &q;

    if (reserved_question_id_ == 0)
        return Result::Internal; // the counter was lost and there was no randomness to replace it
    // The question id is the AES-GCM nonce counter. Ids are reserved in flash in blocks
    // BEFORE use, so that no power cut, however timed, can make the unit reuse one.
    if (next_question_id_ >= reserved_question_id_) {
        reserved_question_id_ = next_question_id_ + 16;
        if (!saveState()) {
            reserved_question_id_ = next_question_id_;
            return Result::Storage;
        }
    }
    uint32_t id = next_question_id_++;
    size_t len = 0;
    Result r = sealQuestion(cfg_.unit_key, cfg_.unit_id, id, cfg_.lang, category, battery, text, slot->packet, len);
    if (r != Result::Ok)
        return r;
    slot->len = (uint8_t)len;
    slot->info = QuestionInfo();
    slot->info.question_id = id;
    slot->info.state = QuestionState::Waiting;
    slot->info.asked_at = t;
    slot->ref = questionRef(cfg_.unit_key, cfg_.unit_id, id);
    slot->tx_count = 0;
    slot->last_tx = 0;
    limiter_.record(t);
    saveQuestions();
    saveState();
    question_id = id;
    return Result::Ok;
}

bool Unit::nextOutgoing(uint8_t out[kMaxPayload], size_t &n, uint32_t &to_node, uint32_t &question_id)
{
    uint32_t up = platform_.uptimeSeconds();
    for (auto &q : questions_) {
        bool due = q.info.state == QuestionState::Waiting;
        if (q.info.state == QuestionState::Sent && q.tx_count < kMaxTransmissions)
            due = q.last_tx == 0 || up - q.last_tx >= kRepeatAfterS[q.tx_count - 1 < 2 ? q.tx_count - 1 : 1];
        if (!due)
            continue;
        // Repeats go to the next crisis-centre radio, if there is more than one.
        if (!trust_.authorityNodeFor(cfg_.regions, cfg_.n_regions, q.tx_count, to_node) &&
            !trust_.authorityNodeFor(cfg_.regions, cfg_.n_regions, 0, to_node))
            return false;
        memcpy(out, q.packet, q.len);
        n = q.len;
        question_id = q.info.question_id;
        return true;
    }
    return false;
}

void Unit::markSent(uint32_t question_id)
{
    for (auto &q : questions_)
        if (q.info.question_id == question_id && q.info.state != QuestionState::Empty) {
            if (q.info.state == QuestionState::Waiting)
                q.info.state = QuestionState::Sent;
            q.tx_count++;
            q.last_tx = platform_.uptimeSeconds();
            if (q.last_tx == 0)
                q.last_tx = 1;
            saveQuestions();
            return;
        }
}

QuestionInfo Unit::questionAt(size_t slot) const { return slot < kQuestionSlots ? questions_[slot].info : QuestionInfo(); }

// ------------------------------------------------------------------ reports
void Unit::startReports()
{
    schedule_.configure(cfg_.report_interval);
    if (!cfg_.locked || !cfg_.has_key)
        return;
    Health health;
    platform_.health(health);
    const uint32_t up = platform_.uptimeSeconds();
    schedule_.start(up, health.version != reported_version_);
    const int newest = validSlot(0);
    if (newest >= 0)
        schedule_.alert(up, alerts_[newest].report_window);
}

// Reserved in flash in blocks BEFORE use, like the ids of questions. 0: that failed.
uint32_t Unit::newReportId()
{
    if (next_report_id_ >= reserved_report_id_ && reserved_report_id_) {
        reserved_report_id_ = next_report_id_ + 16;
        if (!saveReport()) {
            reserved_report_id_ = next_report_id_;
            return 0;
        }
    }
    return reserved_report_id_ ? next_report_id_++ : 0;
}

bool Unit::nextReport(uint8_t out[kMaxPayload], size_t &n, uint32_t &to_node)
{
    if (!cfg_.locked || !cfg_.has_key)
        return false;
    const uint32_t up = platform_.uptimeSeconds();
    if (validSlot(0) < 0)
        schedule_.noAlert();
    Status s;
    s.reason = schedule_.due(up);
    if (!s.reason)
        return false;
    // To the next crisis-centre radio, if there is one, when the last report was not confirmed.
    size_t radios = 0;
    while (radios < kMaxNodeIds && trust_.authorityNodeFor(cfg_.regions, cfg_.n_regions, radios, to_node))
        radios++;
    if (!radios || !trust_.authorityNodeFor(cfg_.regions, cfg_.n_regions, unanswered_ % radios, to_node))
        return false;
    const uint32_t id = newReportId();
    if (!id) {
        schedule_.postpone(up, 3600);
        return false;
    }
    // The alerts, newest first. After an alert those that are valid, or at least the newest: it may have expired.
    bool listed[kAlertSlots] = {false};
    while (s.n_alerts < kStatusAlerts) {
        int newest = -1;
        for (int i = 0; i < (int)kAlertSlots; i++)
            if (alerts_[i].used && !listed[i] && (newest < 0 || alerts_[i].info.issued_at > alerts_[newest].info.issued_at))
                newest = i;
        if (newest < 0)
            break;
        const AlertInfo &a = alerts_[newest].info;
        listed[newest] = true;
        if (s.reason == kStatusAlert && s.n_alerts && expired(a))
            continue;
        s.alerts[s.n_alerts].msg_id = a.msg_id;
        s.alerts[s.n_alerts++].state = a.state;
    }
    platform_.health(s.health);
    s.router = cfg_.router;
    s.uptime_s = up;
    s.starts = starts_;
    s.crashes = crashes_;
    s.refused = refused_;
    s.refused_why = refused_why_;
    s.bulletin = trust_.serial(cfg_.bundle_root);
    uint8_t plain[kStatusMax];
    if (sealStatus(cfg_.unit_key, cfg_.unit_id, id, Bytes(plain, encodeStatus(s, plain)), out, n) != Result::Ok)
        return false;
    pending_.id = id;
    pending_.reason = s.reason;
    memcpy(pending_.alerts, s.alerts, sizeof(s.alerts));
    pending_.n_alerts = s.n_alerts;
    return true;
}

void Unit::reportSent()
{
    const uint32_t up = platform_.uptimeSeconds();
    for (size_t i = sizeof(reports_) / sizeof(reports_[0]) - 1; i; i--)
        reports_[i] = reports_[i - 1];
    reports_[0] = pending_;
    schedule_.sent(up, pending_.reason);
    report_sent_ = up ? up : 1;
    report_received_ = false;
    unanswered_++;
    Health health;
    platform_.health(health);
    if (pending_.reason != kStatusAlert && health.version != reported_version_) {
        reported_version_ = health.version;
        saveReport();
    }
}

ReportInfo Unit::reportInfo() const
{
    ReportInfo r;
    r.on = cfg_.locked && cfg_.has_key && schedule_.on();
    if (r.on) {
        const uint32_t up = platform_.uptimeSeconds();
        r.sent_ago_s = report_sent_ ? up - report_sent_ : kReportsOff;
        r.received = report_received_;
        r.next_s = schedule_.next(up);
    }
    return r;
}

Result Unit::handleReceipt(const Header &h, Bytes refs)
{
    if (h.part != 0 || h.parts != 1 || h.key_id != 0 || refs.size == 0 || refs.size % 4)
        return Result::Malformed;
    if (!cfg_.has_key)
        return Result::OutOfScope;
    auto names = [&](uint8_t type, uint32_t id) {
        const uint32_t ref = receiptRef(cfg_.unit_key, type, cfg_.unit_id, id);
        for (size_t i = 0; i < refs.size; i += 4)
            if (rd32(refs.data + i) == ref)
                return true;
        return false;
    };
    Result result = Result::OutOfScope; // somebody else's
    for (auto &q : questions_)
        if ((q.info.state == QuestionState::Waiting || q.info.state == QuestionState::Sent) && names(kQuestion, q.info.question_id)) {
            q.info.state = QuestionState::Arrived;
            saveQuestions();
            listener_.onReceipt(q.info.question_id);
            result = Result::Ok;
        }
    for (auto &r : reports_) {
        if (!r.id || !names(kStatus, r.id))
            continue;
        r.id = 0;
        unanswered_ = 0;
        if (&r == &reports_[0])
            report_received_ = true;
        if (r.reason != kStatusAlert) {
            schedule_.received(platform_.uptimeSeconds());
            refused_ = refused_why_ = 0;
        }
        for (size_t i = 0; i < r.n_alerts; i++)
            for (auto &s : alerts_)
                if (s.used && s.info.msg_id == r.alerts[i].msg_id)
                    s.info.known |= r.alerts[i].state;
        saveReport();
        listener_.onReceipt(0);
        result = Result::Ok;
    }
    return result;
}

// ------------------------------------------------------------------ settings and provisioning
bool Unit::setLanguage(const char *lang)
{
    size_t n = strlen(lang);
    if (!langValid(Str{lang, n}))
        return false;
    memcpy(cfg_.lang, lang, n + 1);
    saveConfig();
    return true;
}

Result Unit::kemBegin(const uint8_t *seed)
{
    if (cfg_.locked)
        return Result::NotAuthorized;
    if (!kem_)
        kem_ = new (std::nothrow) KemState();
    if (!kem_)
        return Result::Internal;
    return hl::kemBegin(*kem_, seed) ? Result::Ok : Result::Internal;
}

Result Unit::kemFinish(const uint8_t ct[kMlkemCtLen], const uint8_t station_x_pub[32], uint32_t unit_id, uint8_t confirm[kKeyConfirmLen])
{
    if (cfg_.locked)
        return Result::NotAuthorized;
    if (!kem_ || !kem_->active || unit_id == 0)
        return Result::Malformed;
    uint8_t key[32];
    bool ok = hl::kemFinish(*kem_, ct, station_x_pub, unit_id, key, confirm);
    delete kem_;
    kem_ = nullptr;
    if (!ok)
        return Result::BadTag;
    memcpy(cfg_.unit_key, key, 32);
    wipe(key, sizeof(key));
    cfg_.unit_id = unit_id;
    cfg_.has_key = true;
    saveConfig();
    return Result::Ok;
}

Result Unit::installBundle(Bytes sealed) { return applyBundle(sealed, false); }

Result Unit::applyBundle(Bytes sealed, bool from_storage)
{
    Header h;
    Bytes m, body;
    if (!unseal(sealed, h, m) || h.type != kBundle)
        return Result::Malformed;
    // Only a root compiled into this firmware may configure the unit. Roots that an
    // earlier bundle added are trusted for key bulletins, not for bundles.
    bool pinned = false;
    for (size_t i = 0; i < n_pinned_; i++)
        pinned = pinned || pinned_ids_[i] == h.key_id;
    const RootKey *root = pinned ? trust_.root(h.key_id) : nullptr;
    if (!root)
        return Result::UnknownKey;
    if (!from_storage && cfg_.has_bundle && cfg_.bundle_root == h.key_id && h.epoch <= cfg_.bundle_serial)
        return h.epoch == cfg_.bundle_serial ? Result::Duplicate : Result::Rollback;
    Result r = verifyRootSigned(*root, h, m, body);
    if (r != Result::Ok)
        return r;
    Bundle *b = new (std::nothrow) Bundle();
    if (!b)
        return Result::Internal;
    if (!decodeBundle(body, *b) || b->root_id != h.key_id || b->serial != h.epoch) {
        delete b;
        return Result::Malformed;
    }
    if (!from_storage && !storage_.write("bundle", sealed)) {
        delete b;
        return Result::Storage;
    }
    for (size_t i = 0; i < b->n_extra_roots; i++) {
        RootKey *rk = new (std::nothrow) RootKey();
        if (!rk)
            break;
        rk->root_id = b->extra_roots[i].root_id;
        memcpy(rk->ed25519, b->extra_roots[i].ed25519.data, kEdPubLen);
        memcpy(rk->mldsa65, b->extra_roots[i].mldsa65.data, kMldsaPubLen);
        trust_.addRoot(*rk);
        delete rk;
    }
    for (size_t i = 0; i < b->n_keys; i++) {
        Header kh;
        Bytes km;
        if (unseal(b->keys[i], kh, km))
            trust_.installKeys(kh, km); // Duplicate / Rollback are fine: we keep the newer one
    }
    cfg_.n_regions = (uint8_t)b->n_regions;
    for (size_t i = 0; i < b->n_regions; i++) {
        memcpy(cfg_.regions[i], b->regions[i].data, b->regions[i].size);
        cfg_.regions[i][b->regions[i].size] = 0;
    }
    cfg_.router = b->role == 1;
    cfg_.q_min_interval = b->question_min_interval_s;
    cfg_.q_max_per_day = b->question_max_per_day;
    limiter_.configure(cfg_.q_min_interval, cfg_.q_max_per_day);
    cfg_.report_interval = b->report_interval_s;
    cfg_.radio = RadioConfig();
    memcpy(cfg_.radio.channel_name, b->channel_name.data, b->channel_name.size);
    memcpy(cfg_.radio.channel_psk, b->channel_psk.data, 32);
    cfg_.radio.modem_preset = b->modem_preset;
    cfg_.radio.has_admin_key = b->admin_key.size == 32;
    if (cfg_.radio.has_admin_key)
        memcpy(cfg_.radio.admin_key, b->admin_key.data, 32);
    cfg_.radio.router = cfg_.router;
    cfg_.has_bundle = true;
    cfg_.bundle_serial = h.epoch;
    cfg_.bundle_root = h.key_id;
    advanceTime(b->issued_at);
    advanceTime(trust_.newestIssuedAt());
    if (!from_storage) { // at boot begin() does this, when the newer bulletins are loaded too
        dropTimeOfRevokedKeys();
        dropAlertsOfRevokedKeys();
        startReports();
    }
    delete b;
    return Result::Ok;
}

bool Unit::radioConfig(RadioConfig &out) const
{
    if (!cfg_.has_bundle)
        return false;
    out = cfg_.radio;
    return true;
}

Result Unit::lock()
{
    if (cfg_.locked)
        return Result::Duplicate;
    if (!cfg_.has_bundle || trust_.keyCount() == 0 || (!cfg_.router && !cfg_.has_key))
        return Result::NotProvisioned;
    cfg_.locked = true;
    saveConfig();
    saveState();
    reported_version_ = kNoVersion;
    starts_ = crashes_ = 0;
    saveReport();
    startReports();
    return Result::Ok;
}
} // namespace hl
