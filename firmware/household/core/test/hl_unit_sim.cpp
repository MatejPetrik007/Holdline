// A Holdline unit on stdin/stdout: the real unit engine and local link, without a radio.
// SPDX-License-Identifier: GPL-3.0-only
//
//   hl_unit_sim <vectors.txt> [node-number-hex]
//
// For testing tooling that talks to units (provisioning stations, consoles, updaters)
// without hardware. It pins the THROWAWAY root of the test vectors. One command per line,
// byte strings in hex; every command answers with exactly one line starting with its name,
// preceded by any "event ..." lines it caused.
//
//   local <frame>            local-link request (core/hl_local.h)      -> local <reply frame>
//   radio <packet>           a Holdline broadcast heard on the radio   -> radio <result>
//   relay <from> <to> <pkt>  would the unit rebroadcast it? (to = ffffffff for broadcast) -> relay 0|1
//   tx                       next question packet the unit wants to transmit -> tx <to> <packet> | tx none
//   report [seconds]         let time pass until the unit sends its next report to the crisis centre, at most that
//                            long (default 2 days)                     -> report <seconds> <to> <packet> | report none
//   confirm <msg_id>         somebody presses the button on this alert -> confirm 0|1
//   board <battery> <hops> <snr> <rssi>
//                            what the next reports say about the unit; its version is that of `publisher` -> board ok
//   show [n]                 valid alert number n, 0 = newest          -> show <msg_id> <severity> <lang> <fallback 0|1> 0 <text> | show none
//   faq <index>              FAQ entry, 0 = newest                     -> faq <faq_id> <lang> <question> <answer> | faq none
//   questions                state of the unit's own questions         -> questions <id>:<state>,...
//   state                                                              -> state provisioned=0|1 key=0|1 router=0|1 unit=<hex> lang=<xx> roots=<n> keys=<n> restart=<n>
//   rtc <unix seconds>       set the wall clock (0 = none)             -> rtc ok
//   advance <seconds>        let time pass                             -> advance ok
//   reboot                   power cycle, keeping the flash            -> reboot ok
//   provision                activate the unit with the vectors' bundle and unit key -> provision <result>
//   publisher <ed25519> <mldsa65> <board> <version>
//                            accept signed updates like a real unit running <version> on <board>;
//                            without it UPDATE_* answers Unsupported   -> publisher ok
//   image                    the last installed update                 -> image <version> <size> <sha512> | image none
#include "../hl_local.h"
#include "../hl_sha512.h"
#include "test_util.h"
#include <iostream>

using namespace hl;

namespace
{
struct SimHost : LocalHost, Listener {
    Unit *unit = nullptr;
    uint32_t node = 0x51a70001;
    int restarts = 0;
    uint32_t nodeNumber() override { return node; }
    std::string runs = "0.0.0-sim", on = "host-sim";
    std::vector<uint8_t> ed, pq; // publisher keys; empty = updates are not supported
    ReleaseInfo release;
    std::vector<uint8_t> image; // stands for the inactive app partition
    bool updating = false, installed = false;
    const char *version() override { return runs.c_str(); }
    const char *board() override { return on.c_str(); }
    bool devKeys() override { return true; }
    Version firmwareFloor() override
    {
        Version v;
        parseVersion(runs.c_str(), runs.size(), v);
        return v;
    }
    void configChanged() override {}
    void restartSoon() override { restarts++; }
    Result ask(const char *text, uint8_t category, uint32_t &wait) override
    {
        uint32_t qid;
        return unit->ask(Str{text, strlen(text)}, category, 77, qid, wait);
    }
    // The checks and their order are those of module/Holdline/HoldlineUpdate.cpp, without the flash.
    Result updateBegin(Bytes manifest, Bytes signature) override
    {
        updating = false;
        if (ed.empty())
            return Result::Unsupported;
        PublisherKeys keys{ed.data(), pq.data()};
        Result r = verifyManifest(manifest, signature, keys, release);
        if (r == Result::Ok)
            r = checkInstallable(release, board(), firmwareFloor(), devKeys());
        if (r != Result::Ok)
            return r;
        image.clear();
        updating = true;
        return Result::Ok;
    }
    Result updateWrite(Bytes chunk) override
    {
        if (!updating)
            return ed.empty() ? Result::Unsupported : Result::NotAuthorized;
        if (image.size() + chunk.size > release.size) {
            updating = false;
            return Result::TooLarge;
        }
        image.insert(image.end(), chunk.data, chunk.data + chunk.size);
        return Result::Ok;
    }
    Result updateFinish() override
    {
        if (!updating)
            return ed.empty() ? Result::Unsupported : Result::NotAuthorized;
        updating = false;
        uint8_t digest[kHashLen];
        Sha512 h;
        h.update(Bytes(image.data(), image.size()));
        h.finish(digest);
        if (image.size() != release.size || !ctEqual(digest, release.sha512, kHashLen))
            return Result::BadSignature;
        const Version &v = release.version;
        runs = std::to_string(v.major) + "." + std::to_string(v.minor) + "." + std::to_string(v.patch) + (v.prerelease ? "-pre" : "");
        installed = true;
        return Result::Ok;
    }
    void onAlert(uint32_t id) override { printf("event alert %08x\n", id); }
    void onAlertCancelled(uint32_t id) override { printf("event cancelled %08x\n", id); }
    void onFaq(uint32_t id, uint32_t q) override { printf("event faq %u %u\n", id, q); }
    void onKeysUpdated(uint32_t root, uint32_t serial) override { printf("event keys %u %u\n", root, serial); }
    void onReceipt(uint32_t question) override { printf("event receipt %u\n", question); } // 0 = a report
};

std::string hexOf(const uint8_t *p, size_t n) { return n ? tohex(p, n) : std::string("-"); }
std::string hexOf(Str s) { return hexOf((const uint8_t *)s.data, s.size); }
} // namespace

int main(int argc, char **argv)
{
    if (argc < 2) {
        fprintf(stderr, "usage: %s <vectors.txt> [node-number-hex]\n", argv[0]);
        return 2;
    }
    V.load(argv[1]);
    static MemStorage storage;
    static FakePlatform platform;
    static SimHost host;
    if (argc > 2)
        host.node = (uint32_t)strtoul(argv[2], nullptr, 16);
    static RootKey pinned;
    pinned.root_id = V.num("roots.cz.root_id");
    memcpy(pinned.ed25519, V.bytes("roots.cz.ed25519_public").data(), kEdPubLen);
    memcpy(pinned.mldsa65, V.bytes("roots.cz.mldsa65_public").data(), kMldsaPubLen);
    LocalLink *link = nullptr;
    auto boot = [&]() {
        Version v;
        parseVersion(host.runs.c_str(), host.runs.size(), v);
        platform.board.version = packVersion(v);
        delete link;
        delete host.unit;
        host.unit = new Unit(storage, platform, host);
        host.unit->begin(&pinned, 1);
        link = new LocalLink(*host.unit, host);
    };
    boot();
    setvbuf(stdout, nullptr, _IOLBF, 0);
    static uint8_t buf[kMaxSealedMessage];
    std::string line;
    while (std::getline(std::cin, line)) {
        std::istringstream in(line);
        std::string cmd, a, b, c, d;
        in >> cmd >> a >> b >> c >> d;
        Unit &u = *host.unit;
        if (cmd == "local") {
            auto req = unhex(a);
            uint8_t reply[kMaxDataPayload];
            size_t n = link->handle(B(req), reply);
            printf("local %s\n", hexOf(reply, n).c_str());
        } else if (cmd == "radio") {
            auto p = unhex(a);
            printf("radio %s\n", resultName(u.onPacket(B(p))));
        } else if (cmd == "relay") {
            auto p = unhex(c);
            uint32_t to = (uint32_t)strtoul(b.c_str(), nullptr, 16);
            printf("relay %d\n", u.shouldRelay(B(p), (uint32_t)strtoul(a.c_str(), nullptr, 16), to, to == 0xffffffffu) ? 1 : 0);
        } else if (cmd == "tx") {
            uint8_t out[kMaxPayload];
            size_t n = 0;
            uint32_t to = 0, qid = 0;
            if (u.nextOutgoing(out, n, to, qid)) {
                u.markSent(qid);
                printf("tx %08x %s\n", to, hexOf(out, n).c_str());
            } else
                printf("tx none\n");
        } else if (cmd == "report") {
            const uint32_t limit = a.empty() ? 2 * 86400 : (uint32_t)strtoul(a.c_str(), nullptr, 10);
            uint8_t out[kMaxPayload];
            size_t n = 0;
            uint32_t to = 0, waited = 0;
            bool sent = false;
            for (; waited < limit && !(sent = u.nextReport(out, n, to)); waited += 5) {
                platform.uptime += 5;
                if (platform.rtc)
                    platform.rtc += 5;
            }
            if (sent) {
                u.reportSent();
                printf("report %u %08x %s\n", waited, to, hexOf(out, n).c_str());
            } else
                printf("report none\n");
        } else if (cmd == "confirm") {
            printf("confirm %d\n", u.confirmAlert((uint32_t)strtoul(a.c_str(), nullptr, 16), false) ? 1 : 0);
        } else if (cmd == "board") {
            platform.board.battery = (uint8_t)strtoul(a.c_str(), nullptr, 10);
            platform.board.hops = (uint8_t)strtoul(b.c_str(), nullptr, 10);
            platform.board.snr = (int8_t)strtol(c.c_str(), nullptr, 10);
            platform.board.rssi = (int16_t)strtol(d.c_str(), nullptr, 10);
            platform.board.heard_at = platform.uptime;
            printf("board ok\n");
        } else if (cmd == "show") {
            AlertInfo info;
            Alert al;
            if (u.alertAt((size_t)strtoul(a.c_str(), nullptr, 10), info, al, buf, sizeof(buf))) {
                Chosen ch = chooseText(al, u.language());
                printf("show %08x %u %.*s %d 0 %s\n", info.msg_id, info.severity, (int)ch.lang.size, ch.lang.data, ch.is_fallback ? 1 : 0, hexOf(ch.text).c_str());
            } else
                printf("show none\n");
        } else if (cmd == "faq") {
            Faq f;
            if (u.faqAt((size_t)strtoul(a.c_str(), nullptr, 10), f, buf, sizeof(buf))) {
                ChosenFaq ch = chooseFaq(f, u.language());
                printf("faq %u %.*s %s %s\n", f.faq_id, (int)ch.lang.size, ch.lang.data, hexOf(ch.question).c_str(), hexOf(ch.answer).c_str());
            } else
                printf("faq none\n");
        } else if (cmd == "questions") {
            static const char *names[] = {"empty", "waiting", "sent", "answered", "arrived"};
            std::string out;
            for (size_t i = 0; i < kQuestionSlots; i++) {
                QuestionInfo q = u.questionAt(i);
                if (q.state != QuestionState::Empty)
                    out += (out.empty() ? "" : ",") + std::to_string(q.question_id) + ":" + names[(int)q.state];
            }
            printf("questions %s\n", out.empty() ? "-" : out.c_str());
        } else if (cmd == "state") {
            printf("state provisioned=%d key=%d router=%d unit=%08x lang=%s roots=%zu keys=%zu restart=%d\n", u.provisioned(), u.hasUnitKey(), u.isRouter(), u.unitId(),
                   u.language(), u.trust().rootCount(), u.trust().keyCount(), host.restarts);
        } else if (cmd == "rtc") {
            platform.rtc = (uint32_t)strtoul(a.c_str(), nullptr, 10);
            printf("rtc ok\n");
        } else if (cmd == "advance") {
            uint32_t s = (uint32_t)strtoul(a.c_str(), nullptr, 10);
            platform.uptime += s;
            if (platform.rtc)
                platform.rtc += s;
            u.tick();
            printf("advance ok\n");
        } else if (cmd == "reboot") {
            boot();
            printf("reboot ok\n");
        } else if (cmd == "provision") {
            platform.rtc = V.num("now");
            auto bundle = V.bytes("bundle.sealed"), seed = V.bytes("kem.unit_mlkem_coins"), xs = V.bytes("kem.unit_x25519_secret");
            seed.insert(seed.end(), xs.begin(), xs.end());
            uint8_t confirm[kKeyConfirmLen];
            Result r = u.installBundle(B(bundle));
            if (r == Result::Ok)
                r = u.kemBegin(seed.data());
            if (r == Result::Ok)
                r = u.kemFinish(V.bytes("kem.station_mlkem_ciphertext").data(), V.bytes("kem.station_x25519_public").data(), V.num("kem.unit_id"), confirm);
            if (r == Result::Ok)
                r = u.lock();
            printf("provision %s\n", resultName(r));
        } else if (cmd == "publisher") {
            host.ed = unhex(a);
            host.pq = unhex(b);
            host.on = c;
            host.runs = d;
            bool ok = host.ed.size() == kEdPubLen && host.pq.size() == kMldsaPubLen;
            if (!ok)
                host.ed.clear();
            printf("publisher %s\n", ok ? "ok" : "error");
        } else if (cmd == "image") {
            if (host.installed)
                printf("image %s %u %s\n", host.runs.c_str(), host.release.size, hexOf(host.release.sha512, kHashLen).c_str());
            else
                printf("image none\n");
        } else if (!cmd.empty())
            printf("%s error unknown command\n", cmd.c_str());
    }
    delete link;
    delete host.unit;
    return 0;
}
