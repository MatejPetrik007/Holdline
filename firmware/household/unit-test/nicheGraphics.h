// The whole firmware as a program on a computer, for tests: upstream's simulated radio, a display that writes
// pictures, and commands in place of the button, the antenna and the phone. unit.mjs drives it.
// SPDX-License-Identifier: GPL-3.0-only
//
// Upstream includes this file once, in main.cpp, and calls setupNicheGraphics(). Byte strings are in hex.
//
// Commands come on file descriptor 3, one per line, and each gets one line "= <answer>" on descriptor 4:
//   activate <bundle> <seed> <ciphertext> <x25519> <unit_id>   what the provisioning station does over the cable
//   clock <seconds since 1970>      as a phone or a GPS would set it
//   skip <seconds>                  that much time passes at once, for the whole firmware
//   hear <from> <to> <id> <hop limit> <port> <request id> <payload | ->   a packet on the air, on the unit's channel
//   airtime rx | tx <seconds>       the channel was busy for so long, or the unit itself has sent for so long
//   press short | long
//   phone <ToRadio message>         from a connected phone. From then on it gets everything the unit has for one
//   router                          the role a bundle for a relay router sets
//   state                           -> JSON
//   off                             power cut
// What happens meanwhile comes on descriptor 4 as well:
//   sent <from> <to> <id> <hop limit> <port> <payload>
//   phone <FromRadio message>
//   picture <file name in $UNIT_PICTURES>
#pragma once
#include "configuration.h"
#ifdef MESHTASTIC_INCLUDE_NICHE_GRAPHICS
#include "PowerFSM.h"
#include "airtime.h"
#include "gps/RTC.h"
#include "graphics/niche/Drivers/EInk/EInk.h"
#include "graphics/niche/InkHUD/InkHUD.h"
#include "graphics/niche/InkHUD/Persistence.h"
#include "main.h"
#include "mesh/MeshService.h"
#include "mesh/PhoneAPI.h"
#include "mesh/Router.h"
#include "mesh/mesh-pb-constants.h"
#include "modules/optional/Holdline/HoldlineApplets.h"
#include "modules/optional/Holdline/HoldlineModule.h"
#include <atomic>
#include <fcntl.h>
#include <sstream>
#include <stdarg.h>
#include <string>
#include <unistd.h>
#include <vector>

namespace unittest
{
void say(const char *format, ...)
{
    char line[2048];
    va_list args;
    va_start(args, format);
    int n = vsnprintf(line, sizeof(line) - 1, format, args);
    va_end(args);
    n = n < (int)sizeof(line) - 1 ? n : (int)sizeof(line) - 2;
    line[n++] = '\n';
    if (write(4, line, n) != n)
        _exit(1); // nobody listens any more
}
std::string hex(const uint8_t *p, size_t n)
{
    static const char d[] = "0123456789abcdef";
    std::string s;
    for (size_t i = 0; i < n; i++)
        s += {d[p[i] >> 4], d[p[i] & 15]};
    return n ? s : "-";
}
std::vector<uint8_t> unhex(const std::string &s)
{
    std::vector<uint8_t> v;
    for (size_t i = 0; s != "-" && i + 1 < s.size(); i += 2)
        v.push_back((uint8_t)std::stoi(s.substr(i, 2), nullptr, 16));
    return v;
}
uint32_t number(const std::string &s) { return (uint32_t)std::stoul(s, nullptr, 16); }

std::atomic<uint32_t> skippedMs{0};
} // namespace unittest

// The linker sends every call of these two here (--wrap in platformio.ini): millis() and RadioInterface::beginSending(),
// which every packet goes through on its way to the antenna. It is encrypted by then, so whoever hears it can read it.
extern "C" {
unsigned long __real_millis();
unsigned long __wrap_millis() { return (uint32_t)(__real_millis() + unittest::skippedMs); }

size_t __real__ZN14RadioInterface12beginSendingEP22_meshtastic_MeshPacket(RadioInterface *radio, meshtastic_MeshPacket *p);
size_t __wrap__ZN14RadioInterface12beginSendingEP22_meshtastic_MeshPacket(RadioInterface *radio, meshtastic_MeshPacket *p)
{
    meshtastic_MeshPacket copy = *p;
    if (perhapsDecode(&copy) == DecodeState::DECODE_SUCCESS)
        unittest::say("sent %08x %08x %08x %u %d %s", (unsigned)getFrom(p), (unsigned)p->to, (unsigned)p->id, (unsigned)p->hop_limit,
                      (int)copy.decoded.portnum, unittest::hex(copy.decoded.payload.bytes, copy.decoded.payload.size).c_str());
    return __real__ZN14RadioInterface12beginSendingEP22_meshtastic_MeshPacket(radio, p);
}
}

namespace unittest
{

// The panel of the Heltec Wireless Paper (122 x 250). Every refresh becomes a picture.
class Panel : public NicheGraphics::Drivers::EInk
{
  public:
    Panel() : EInk(122, 250, (UpdateTypes)(UpdateTypes::FULL | UpdateTypes::FAST)) {}
    void begin(SPIClass *, uint8_t, uint8_t, uint8_t, uint8_t = -1) override {}
    void update(uint8_t *image, UpdateTypes type) override
    {
        static int count = 0;
        char name[32], path[300];
        snprintf(name, sizeof(name), "%03d_%s.pbm", count++, type == UpdateTypes::FULL ? "full" : "fast");
        snprintf(path, sizeof(path), "%s/%s", getenv("UNIT_PICTURES"), name);
        const size_t row = (width + 7) / 8;
        if (FILE *f = fopen(path, "wb")) {
            fprintf(f, "P4\n%u %u\n", (unsigned)width, (unsigned)height);
            for (size_t i = 0; i < row * height; i++)
                fputc((uint8_t)~image[i], f);
            fclose(f);
        }
        say("picture %s", name);
        beginPolling(50, type == UpdateTypes::FULL ? 1500 : 400); // the time such a panel takes
    }

  protected:
    bool isUpdateDone() override { return true; }
};

class Phone : public PhoneAPI
{
  public:
    Phone() { api_type = TYPE_BLE; }

  protected:
    bool checkIsConnected() override { return true; }
};

class Commands : public concurrency::OSThread
{
    std::string input;
    Phone *phone = nullptr;

  public:
    Commands() : OSThread("UnitTest") { fcntl(3, F_SETFL, fcntl(3, F_GETFL) | O_NONBLOCK); }

    int32_t runOnce() override
    {
        char buf[4096];
        ssize_t n;
        while ((n = read(3, buf, sizeof(buf))) > 0)
            input.append(buf, n);
        if (n == 0)
            _exit(0); // the test is over
        for (size_t end; (end = input.find('\n')) != std::string::npos;) {
            const std::string line = input.substr(0, end);
            input.erase(0, end + 1);
            say("= %s", run(line).c_str());
        }
        static uint8_t out[MAX_TO_FROM_RADIO_SIZE];
        while (size_t size = phone ? phone->getFromRadio(out) : 0)
            say("phone %s", hex(out, size).c_str());
        return 10;
    }

  private:
    std::string run(const std::string &line)
    {
        std::istringstream words(line);
        std::string cmd, w[7];
        words >> cmd;
        for (auto &x : w)
            words >> x;
        auto *hud = NicheGraphics::InkHUD::InkHUD::getInstance();
        hl::Unit &unit = holdlineModule->unit();
        if (cmd == "activate") {
            const auto bundle = unhex(w[0]), seed = unhex(w[1]), ct = unhex(w[2]), x = unhex(w[3]);
            uint8_t confirm[hl::kKeyConfirmLen];
            hl::Result r = unit.installBundle(hl::Bytes(bundle.data(), bundle.size()));
            if (r == hl::Result::Ok)
                r = unit.kemBegin(seed.data());
            if (r == hl::Result::Ok)
                r = unit.kemFinish(ct.data(), x.data(), number(w[4]), confirm);
            if (r == hl::Result::Ok && unit.setLanguage("cs"))
                r = unit.lock();
            ((hl::LocalHost *)holdlineModule)->configChanged(); // as the local link does after LOCK. The restart is up to the test
            return hl::resultName(r);
        }
        if (cmd == "clock") {
            struct timeval tv = {(time_t)std::stoll(w[0]), 0};
            return perhapsSetRTC(RTCQualityNTP, &tv, true) == RTCSetResultSuccess ? "ok" : "refused";
        }
        if (cmd == "skip") {
            skippedMs += (uint32_t)(std::stoul(w[0]) * 1000);
            return "ok";
        }
        if (cmd == "hear") {
            const auto payload = unhex(w[6]);
            meshtastic_MeshPacket *p = packetPool.allocZeroed();
            p->from = number(w[0]);
            p->to = number(w[1]);
            p->id = number(w[2]);
            p->hop_limit = std::stoi(w[3]);
            p->hop_start = 3;
            p->relay_node = p->from & 0xff;
            p->rx_rssi = -80;
            p->rx_snr = 5;
            p->transport_mechanism = meshtastic_MeshPacket_TransportMechanism_TRANSPORT_LORA;
            p->which_payload_variant = meshtastic_MeshPacket_decoded_tag;
            p->decoded.portnum = (meshtastic_PortNum)std::stoi(w[4]);
            p->decoded.request_id = number(w[5]);
            p->decoded.payload.size = payload.size();
            memcpy(p->decoded.payload.bytes, payload.data(), payload.size());
            if (perhapsEncode(p) != meshtastic_Routing_Error_NONE) { // as it comes from the antenna
                packetPool.release(p);
                return "too long";
            }
            router->enqueueReceivedMessage(p);
            return "ok";
        }
        if (cmd == "airtime") {
            airTime->logAirtime(w[0] == "tx" ? TX_LOG : RX_LOG, (uint32_t)(std::stoul(w[1]) * 1000));
            return "ok";
        }
        if (cmd == "press") {
            w[0] == "long" ? hud->longpress() : hud->shortpress();
            return "ok";
        }
        if (cmd == "phone") {
            if (!phone)
                phone = new Phone;
            const auto message = unhex(w[0]);
            return phone->handleToRadio(message.data(), message.size()) ? "ok" : "refused";
        }
        if (cmd == "router") {
            config.device.role = meshtastic_Config_DeviceConfig_Role_ROUTER;
            return "ok";
        }
        if (cmd == "state")
            return state(unit, hud->getActiveApplet());
        if (cmd == "off")
            _exit(0);
        return "unknown command";
    }

    std::string state(hl::Unit &unit, NicheGraphics::InkHUD::Applet *screen)
    {
        std::string alerts, questions;
        hl::AlertInfo a;
        for (size_t i = 0; unit.alertInfo(i, a); i++)
            alerts += (i ? "," : "") + std::string("{\"id\":") + std::to_string(a.msg_id) + ",\"state\":" + std::to_string(a.state) + ",\"known\":" + std::to_string(a.known) + "}";
        for (size_t i = 0; i < hl::kQuestionSlots; i++) {
            const hl::QuestionInfo q = unit.questionAt(i);
            if (q.state != hl::QuestionState::Empty)
                questions += (questions.empty() ? "" : ",") + std::string("{\"id\":") + std::to_string(q.question_id) + ",\"state\":" + std::to_string((int)q.state) + "}";
        }
        const hl::ReportInfo r = unit.reportInfo();
        char b[512];
        snprintf(b, sizeof(b), "{\"node\":%u,\"activated\":%s,\"managed\":%s,\"screen\":\"%s\",\"report\":{\"on\":%s,\"received\":%s,\"next\":%u},\"alerts\":[",
                 (unsigned)nodeDB->getNodeNum(), unit.provisioned() ? "true" : "false", config.security.is_managed ? "true" : "false", screen ? screen->name : "",
                 r.on ? "true" : "false", r.received ? "true" : "false", (unsigned)r.next_s);
        return b + alerts + "],\"questions\":[" + questions + "]}";
    }
};
} // namespace unittest

void setupNicheGraphics()
{
    using namespace NicheGraphics;
    InkHUD::InkHUD *inkhud = InkHUD::InkHUD::getInstance();
    inkhud->setDriver(new unittest::Panel);
    // From here on as in variants/esp32s3/heltec_wireless_paper/nicheGraphics.h
    inkhud->setDisplayResilience(10, 1.5);
    InkHUD::Applet::fontLarge = FREESANS_12PT;
    InkHUD::Applet::fontMedium = FREESANS_9PT;
    InkHUD::Applet::fontSmall = FREESANS_6PT;
    inkhud->persistence->settings.userTiles.maxCount = 2;
    inkhud->persistence->settings.rotation = 3;
    inkhud->persistence->settings.userTiles.count = 1;
    holdlineAddApplets(inkhud);
    inkhud->begin();
    new unittest::Commands;
}
#endif
