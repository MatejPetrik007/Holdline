// SPDX-License-Identifier: GPL-3.0-only
#include "hl_local.h"
#include <new>

namespace hl
{
LocalLink::~LocalLink()
{
    delete[] upload_;
    delete[] download_;
}

size_t LocalLink::handle(Bytes in, uint8_t reply[kMaxDataPayload])
{
    if (in.size < kLocalHeader || in.size > kMaxDataPayload || in.data[0] != kLocalMagic || (in.data[1] & 0x80))
        return 0;
    const uint8_t op = in.data[1];
    const uint16_t seq = rd16(in.data + 2), total = rd16(in.data + 4);
    Bytes data = in.from(kLocalHeader);
    Result r = Result::Unsupported;
    uint8_t *out = reply + kLocalReplyHeader;
    size_t outLen = 0;
    uint16_t outTotal = 0;
    Bytes up(upload_, upload_len_);

    switch (op) {
    case kOpHello: {
        RadioConfig rc;
        out[0] = (uint8_t)((unit_.provisioned() ? kHelloProvisioned : 0) | (unit_.hasUnitKey() ? kHelloHasKey : 0) |
                           (unit_.radioConfig(rc) ? kHelloHasBundle : 0) | (unit_.isRouter() ? kHelloRouter : 0) | (host_.devKeys() ? kHelloDevKeys : 0) |
                           kHelloReports);
        wr32(out + 1, unit_.unitId());
        Version v;
        parseVersion(host_.version(), strlen(host_.version()), v);
        wr32(out + 5, packVersion(v));
        memcpy(out + 9, unit_.language(), 2);
        wr32(out + 11, host_.nodeNumber());
        wr32(out + 15, packVersion(host_.firmwareFloor()));
        size_t bl = strlen(host_.board());
        if (bl > 48)
            bl = 48;
        memcpy(out + 19, host_.board(), bl);
        outLen = 19 + bl;
        r = Result::Ok;
        break;
    }
    case kOpKemBegin:
        r = unit_.kemBegin();
        if (r == Result::Ok) {
            delete[] download_;
            download_len_ = kMlkemPubLen + 32;
            download_ = new (std::nothrow) uint8_t[download_len_];
            if (!download_) {
                r = Result::Internal;
                break;
            }
            memcpy(download_, unit_.kem().mlkem_pub, kMlkemPubLen);
            memcpy(download_ + kMlkemPubLen, unit_.kem().x_pub, 32);
            outTotal = (uint16_t)((download_len_ + kLocalReplyData - 1) / kLocalReplyData);
        }
        break;
    case kOpRead: {
        size_t off = (size_t)seq * kLocalReplyData;
        if (!download_ || off >= download_len_) {
            r = Result::Malformed;
            break;
        }
        outLen = download_len_ - off > kLocalReplyData ? kLocalReplyData : download_len_ - off;
        memcpy(out, download_ + off, outLen);
        outTotal = (uint16_t)((download_len_ + kLocalReplyData - 1) / kLocalReplyData);
        r = Result::Ok;
        break;
    }
    case kOpWrite:
        if (seq == 0) {
            delete[] upload_;
            upload_ = nullptr;
            upload_len_ = 0;
            upload_next_ = 0;
            upload_cap_ = (size_t)total * kLocalData;
            if (total == 0 || upload_cap_ > kLocalUploadMax) {
                r = Result::TooLarge;
                break;
            }
            upload_ = new (std::nothrow) uint8_t[upload_cap_];
        }
        if (!upload_ || seq != upload_next_ || data.size == 0 || upload_len_ + data.size > upload_cap_) {
            r = Result::Malformed;
            break;
        }
        memcpy(upload_ + upload_len_, data.data, data.size);
        upload_len_ += data.size;
        upload_next_++;
        r = Result::Ok;
        break;
    case kOpKemFinish:
        if (up.size != kMlkemCtLen + 32 + 4) {
            r = Result::Malformed;
            break;
        }
        r = unit_.kemFinish(up.data, up.data + kMlkemCtLen, rd32(up.data + kMlkemCtLen + 32), out);
        if (r == Result::Ok)
            outLen = kKeyConfirmLen;
        break;
    case kOpBundle:
        r = unit_.installBundle(up);
        if (r == Result::Ok)
            host_.configChanged();
        break;
    case kOpSealed:
        r = unit_.onSealed(up);
        break;
    case kOpSetLang:
        if (data.size == 2) {
            char lang[3] = {(char)data.data[0], (char)data.data[1], 0};
            r = unit_.setLanguage(lang) ? Result::Ok : Result::Malformed;
            host_.languageChanged();
        } else
            r = Result::Malformed;
        break;
    case kOpLock:
        r = unit_.lock();
        if (r == Result::Ok) {
            host_.configChanged();
            host_.restartSoon(); // the new channel and role take effect after a restart
        }
        break;
    case kOpAsk:
        if (data.size >= 2 && data.size <= 1 + kQuestionTextMax) {
            char text[kQuestionTextMax + 1];
            memcpy(text, data.data + 1, data.size - 1);
            text[data.size - 1] = 0;
            uint32_t wait = 0;
            r = host_.ask(text, data.data[0], wait);
            wr32(out, wait);
            outLen = 4;
        } else
            r = Result::Malformed;
        break;
    case kOpAlert: {
        // What the screen shows, so that the phone needs no keys and cannot show anything else. The screen takes
        // turns when several alerts are valid; the client says which one it wants (nothing = the newest).
        delete[] download_;
        download_ = nullptr;
        download_len_ = 0;
        r = Result::Ok;
        uint8_t *buf = new (std::nothrow) uint8_t[kMaxSealedMessage];
        if (!buf) {
            r = Result::Internal;
            break;
        }
        AlertInfo info;
        Alert a;
        if (unit_.alertAt(data.size ? data.data[0] : 0, info, a, buf, kMaxSealedMessage)) {
            Chosen c = chooseText(a, unit_.language());
            download_len_ = kLocalAlertHeader + c.text.size;
            download_ = new (std::nothrow) uint8_t[download_len_];
            if (download_) {
                wr32(download_, info.msg_id);
                download_[4] = info.severity;
                download_[5] = (uint8_t)((c.is_fallback ? kLocalAlertOriginal : 0) | (info.confirmed() ? kLocalAlertConfirmed : 0) |
                                         (info.confirmationKnown() ? kLocalAlertKnown : 0));
                wr32(download_ + 6, info.issued_at);
                wr32(download_ + 10, info.expires_at);
                download_[14] = c.lang.size == 2 ? (uint8_t)c.lang.data[0] : '?';
                download_[15] = c.lang.size == 2 ? (uint8_t)c.lang.data[1] : '?';
                if (c.text.size)
                    memcpy(download_ + kLocalAlertHeader, c.text.data, c.text.size);
                outTotal = (uint16_t)((download_len_ + kLocalReplyData - 1) / kLocalReplyData);
            } else {
                download_len_ = 0;
                r = Result::Internal;
            }
        }
        delete[] buf;
        break;
    }
    case kOpConfirm:
        if (data.size == 4) {
            r = unit_.confirmAlert(rd32(data.data), true) ? Result::Ok : Result::Expired;
            host_.alertConfirmed();
        } else
            r = Result::Malformed;
        break;
    case kOpReport: {
        const ReportInfo info = unit_.reportInfo();
        out[0] = (uint8_t)((info.on ? kLocalReportOn : 0) | (info.received ? kLocalReportReceived : 0));
        wr32(out + 1, info.sent_ago_s);
        wr32(out + 5, info.next_s);
        outLen = 9;
        r = Result::Ok;
        break;
    }
    case kOpQuestions: {
        bool listed[kQuestionSlots] = {false};
        for (size_t k = 0; k < kQuestionSlots; k++) {
            QuestionInfo newest;
            size_t at = 0;
            for (size_t i = 0; i < kQuestionSlots; i++) {
                const QuestionInfo q = unit_.questionAt(i);
                if (q.state == QuestionState::Empty || listed[i])
                    continue;
                if (newest.state == QuestionState::Empty || q.asked_at > newest.asked_at ||
                    (q.asked_at == newest.asked_at && q.question_id > newest.question_id)) {
                    newest = q;
                    at = i;
                }
            }
            if (newest.state == QuestionState::Empty)
                break;
            listed[at] = true;
            wr32(out + outLen, newest.question_id);
            out[outLen + 4] = (uint8_t)newest.state;
            outLen += 5;
        }
        r = Result::Ok;
        break;
    }
    case kOpUpdateBegin:
        if (data.size == 4 && rd32(data.data) > 0 && rd32(data.data) < up.size)
            r = host_.updateBegin(Bytes(up.data, rd32(data.data)), up.from(rd32(data.data)));
        else
            r = Result::Malformed;
        break;
    case kOpUpdateData:
        r = host_.updateWrite(data);
        break;
    case kOpUpdateEnd:
        r = host_.updateFinish();
        if (r == Result::Ok)
            host_.restartSoon();
        break;
    default:
        break;
    }
    if (op == kOpKemFinish || op == kOpBundle || op == kOpSealed || op == kOpUpdateBegin) { // the upload is consumed
        delete[] upload_;
        upload_ = nullptr;
        upload_len_ = 0;
    }
    reply[0] = kLocalMagic;
    reply[1] = (uint8_t)(op | 0x80);
    reply[2] = (uint8_t)r;
    wr16(reply + 3, seq);
    wr16(reply + 5, outTotal);
    return kLocalReplyHeader + outLen;
}
} // namespace hl
