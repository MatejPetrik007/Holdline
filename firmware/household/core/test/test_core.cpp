// Host tests of the Holdline core against the published test vectors.
// SPDX-License-Identifier: GPL-3.0-only
//
//   test_core <vectors.txt> <repo-root>
//
// Everything is checked against firmware/protocol/test-vectors/vectors.txt, which the
// JavaScript reference codec generates: two independent implementations, same bytes.
#include "test_util.h"
#include "../hl_local.h"
#include <Ed25519.h>
#include <SHA512.h>

using namespace hl;

static void testHash()
{
    uint8_t d[kHashLen];
    sha512(Bytes((const uint8_t *)"abc", 3), d);
    CHECK_HEX(d, kHashLen, "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f");
    std::vector<uint8_t> big(1000000, 'a');
    sha512(Bytes(big.data(), big.size()), d);
    CHECK_HEX(d, kHashLen, "e718483d0ce769644e2e42c7bc15b4638e1f98b13b2044285632a803afa973ebde0ff244877ea60a4cb0432ce577c31beb009c5c2c49aa2e4eadb217ad8cc09b");
    // Every length around the block boundaries, in uneven pieces, against the library that Ed25519 uses.
    for (size_t n = 0; n <= 400; n++) {
        for (size_t i = 0; i < n; i++)
            big[i] = (uint8_t)(31 * i + n);
        uint8_t theirs[kHashLen];
        ::SHA512 library;
        library.update(big.data(), n);
        library.finalize(theirs, sizeof(theirs));
        Sha512 ours;
        for (size_t at = 0, step = 1; at < n; at += step, step = step * 3 % 131 + 1) {
            if (step > n - at)
                step = n - at;
            ours.update(big.data() + at, step);
        }
        ours.finish(d);
        CHECK_MSG(memcmp(d, theirs, kHashLen) == 0, std::to_string(n));
    }
    // RFC 4231 test cases 2 and 6, the second one with a key longer than a block
    HmacSha512 h((const uint8_t *)"Jefe", 4);
    h.update((const uint8_t *)"what do ya want for nothing?", 28);
    h.finish(d);
    CHECK_HEX(d, kHashLen, "164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737");
    std::vector<uint8_t> longKey(131, 0xaa);
    HmacSha512 h6(longKey.data(), longKey.size());
    h6.update((const uint8_t *)"Test Using Larger Than Block-Size Key - Hash Key First", 54);
    h6.finish(d);
    CHECK_HEX(d, kHashLen, "80b24263c7c1a3ebb71493c1dd7be8b49b46d1f41b4aeec1121b013783f8f3526b56d037e05f2598bd0fd2215d6a1e5295e64f73f63f0aec8b915a985d786598");
    // The inputs of RFC 5869 test case 1. The RFC has no results for SHA-512; these come from Python's hmac.
    auto ikm = unhex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b"), salt = unhex("000102030405060708090a0b0c"), info = unhex("f0f1f2f3f4f5f6f7f8f9");
    uint8_t okm[100];
    hkdfSha512(B(ikm), B(salt), B(info), okm, 42);
    CHECK_HEX(okm, 42, "832390086cda71fb47625bb5ceb168e4c8e26a1a16ed34d9fc7fe92c1481579338da362cb8d9f925d7cb");
    hkdfSha512(B(ikm), B(salt), B(info), okm, 100);
    CHECK_HEX(okm, 100, "832390086cda71fb47625bb5ceb168e4c8e26a1a16ed34d9fc7fe92c1481579338da362cb8d9f925d7cbcce0dff7098769cf15959867d571c1715450cb530137be3fb62f3cf32b84feba8f1eb1b563e20d9749b8640b8264c4b69b14ad5199115e1d609c");
}

static void testHeaderAndDecode()
{
    // A full packet must fit in a LoRa frame once Meshtastic has wrapped it (see kMaxPayload).
    CHECK(16 + 3 + 3 + kMaxPayload + 2 <= 255);
    CHECK(kHeaderLen + 4 + kQuestionTextMax + kGcmTagLen <= kMaxPayload);
    auto p = V.bytes("alerts.pl_only.packets.0");
    Header h;
    CHECK(parseHeader(B(p), h));
    CHECK_EQ(h.type, kAlert);
    CHECK_EQ(h.msg_id, V.num("alerts.pl_only.header.msg_id"));
    CHECK_EQ(h.key_id, V.num("alerts.pl_only.header.key_id"));
    CHECK_EQ(h.epoch, V.num("alerts.pl_only.header.epoch"));
    CHECK_EQ(h.parts, 1);
    uint8_t out[kHeaderLen];
    writeHeader(h, out);
    CHECK(memcmp(out, p.data(), kHeaderLen) == 0);
    p[0] = 2; // other protocol version
    CHECK(!parseHeader(B(p), h));
    CHECK(!parseHeader(Bytes(p.data(), 13), h));

    for (const char *name : {"pl_only", "pl_cs", "all_langs", "tesin"}) {
        std::string k = std::string("alerts.") + name;
        auto body = V.bytes(k + ".body");
        Alert a;
        CHECK(decodeAlert(B(body), a));
        CHECK_EQ(a.severity, V.num(k + ".fields.severity"));
        CHECK_EQ(a.issued_at, V.num(k + ".fields.issued_at"));
        CHECK_EQ(a.expires_at, V.num(k + ".fields.expires_at"));
        CHECK_EQ(a.template_code, V.num(k + ".fields.template_code"));
        CHECK(str(a.original_lang) == V.str(k + ".fields.original_lang"));
        CHECK_EQ(a.n_texts, V.num(k + ".fields.texts.#"));
        for (size_t i = 0; i < a.n_texts; i++) {
            CHECK(str(a.texts[i].lang) == V.str(k + ".fields.texts." + std::to_string(i) + ".lang"));
            CHECK(str(a.texts[i].text) == V.str(k + ".fields.texts." + std::to_string(i) + ".text"));
        }
        // Truncating the body anywhere must never crash and never decode to the same alert.
        for (size_t cut = 0; cut < body.size(); cut += 7) {
            Alert t;
            decodeAlert(Bytes(body.data(), cut), t);
        }
    }
    auto fb = V.bytes("faq.body");
    Faq f;
    CHECK(decodeFaq(B(fb), f));
    CHECK_EQ(f.faq_id, V.num("faq.fields.faq_id"));
    CHECK_EQ(f.answers_question_ref, V.num("faq.fields.answers_question_ref"));
    CHECK_EQ(f.n_entries, 3);
    CHECK(str(f.entries[1].answer) == V.str("faq.fields.entries.1.answer"));
    auto kb = V.bytes("keys.pl_old.body");
    Keys *k = new Keys();
    CHECK(decodeKeys(B(kb), *k));
    CHECK_EQ(k->serial, 4);
    CHECK_EQ(k->n_keys, 2);
    CHECK_EQ(k->keys[1].key_id, 0x0202);
    CHECK_EQ(k->keys[1].node_ids[0], 0x43430003u);
    CHECK(strcmp(k->keys[0].scope[1], "CZ-0803") == 0);
    CHECK(memcmp(k->keys[0].public_key, V.bytes("operational.cieszyn.public").data(), 32) == 0);
    delete k;
    auto bb = V.bytes("bundle.body");
    Bundle *b = new Bundle();
    CHECK(decodeBundle(B(bb), *b));
    CHECK(str(b->channel_name) == "OLZA");
    CHECK_EQ(b->n_extra_roots, 1);
    CHECK_EQ(b->n_keys, 2);
    CHECK_EQ(b->question_max_per_day, 10);
    delete b;

    CHECK(utf8Valid("Žluťoučký kůň", strlen("Žluťoučký kůň")));
    CHECK(!utf8Valid("\xc3\x28", 2));
    CHECK(!utf8Valid("\xed\xa0\x80", 3)); // surrogate
    CHECK(!utf8Valid("\xc0\xaf", 2));     // overlong
    CHECK(!utf8Valid("a\0b", 3));
}

static RootKey rootFromVectors(const std::string &name)
{
    RootKey r;
    r.root_id = V.num("roots." + name + ".root_id");
    memcpy(r.ed25519, V.bytes("roots." + name + ".ed25519_public").data(), kEdPubLen);
    memcpy(r.mldsa65, V.bytes("roots." + name + ".mldsa65_public").data(), kMldsaPubLen);
    return r;
}

static void testTrust()
{
    TrustStore *t = new TrustStore();
    RootKey cz = rootFromVectors("cz"), pl = rootFromVectors("pl");
    CHECK(t->addRoot(cz));
    CHECK(t->addRoot(cz)); // same key again is fine
    RootKey bad = cz;
    bad.ed25519[0] ^= 1;
    CHECK(!t->addRoot(bad)); // same id, different key

    Header h;
    Bytes m;
    // Valid Ed25519 half, broken ML-DSA half: must fail. (Checked before the real bulletin
    // is installed; afterwards the same serial is dropped as a duplicate without any crypto.)
    auto half = V.bytes("negative.keys_only_ed25519_valid.sealed");
    CHECK(unseal(B(half), h, m));
    CHECK(t->installKeys(h, m) == Result::BadSignature);
    CHECK_EQ(t->serial(1), 0);
    auto czB = V.bytes("keys.cz.sealed");
    CHECK(unseal(B(czB), h, m));
    CHECK(t->installKeys(h, m) == Result::Ok);
    CHECK(t->installKeys(h, m) == Result::Duplicate);
    CHECK_EQ(t->serial(1), 12);
    const KeyEntry *c[4];
    CHECK_EQ(t->findKeys(0x0101, 7, c, 4), 1);
    CHECK_EQ(t->findKeys(0x0101, 8, c, 4), 0);
    CHECK(t->isAuthorityNode(0x43430011));
    CHECK(!t->isAuthorityNode(0x43430001)); // PL root not trusted yet

    auto plB = V.bytes("keys.pl.sealed");
    CHECK(unseal(B(plB), h, m));
    CHECK(t->installKeys(h, m) == Result::UnknownKey);
    CHECK(t->addRoot(pl));
    CHECK(t->installKeys(h, m) == Result::Ok);
    CHECK(t->isAuthorityNode(0x43430001));

    for (const char *n : {"keys_forged_root", "keys_rollback"}) {
        auto s = V.bytes(std::string("negative.") + n + ".sealed");
        CHECK(unseal(B(s), h, m));
        Result r = t->installKeys(h, m);
        CHECK_MSG(V.str(std::string("negative.") + n + ".expect") == resultName(r), n);
    }
    // The forged bulletin carried serial 99: it must not have moved the serial.
    CHECK_EQ(t->serial(1), 12);

    const char regions[2][kRegionLen] = {"CZ-0803", "CZ"};
    uint32_t node = 0;
    CHECK(t->authorityNodeFor(regions, 2, 0, node));
    CHECK_EQ(node, 0x43430011u); // Český Těšín's own crisis centre first
    CHECK(t->authorityNodeFor(regions, 2, 1, node));
    CHECK_EQ(node, 0x43430001u); // then Cieszyn, whose scope also covers CZ-0803
    delete t;
}

static void testQuestionAndKem()
{
    // Unit side of the hybrid KEM with the vector's randomness.
    KemState *st = new KemState();
    std::vector<uint8_t> seed = V.bytes("kem.unit_mlkem_coins"), xs = V.bytes("kem.unit_x25519_secret");
    seed.insert(seed.end(), xs.begin(), xs.end());
    CHECK(kemBegin(*st, seed.data()));
    CHECK(memcmp(st->mlkem_pub, V.bytes("kem.unit_mlkem_public").data(), kMlkemPubLen) == 0);
    CHECK(memcmp(st->x_pub, V.bytes("kem.unit_x25519_public").data(), 32) == 0);
    uint8_t key[32], confirm[kKeyConfirmLen];
    CHECK(kemFinish(*st, V.bytes("kem.station_mlkem_ciphertext").data(), V.bytes("kem.station_x25519_public").data(), V.num("kem.unit_id"), key, confirm));
    CHECK_HEX(key, 32, V.raw("kem.key").c_str());
    CHECK_HEX(confirm, kKeyConfirmLen, V.raw("kem.confirm").c_str());
    CHECK(!st->active);
    // A small-order X25519 point from the "station" must be refused.
    CHECK(kemBegin(*st, seed.data()));
    uint8_t zero[32] = {0};
    CHECK(!kemFinish(*st, V.bytes("kem.station_mlkem_ciphertext").data(), zero, 1, key, confirm));
    delete st;

    auto ukey = V.bytes("unit.key");
    std::string text = V.str("question.fields.text");
    uint8_t pkt[kMaxPayload];
    size_t n = 0;
    CHECK(sealQuestion(ukey.data(), V.num("unit.unit_id"), V.num("question.fields.question_id"), "cs", (uint8_t)V.num("question.fields.category"),
                       (uint8_t)V.num("question.fields.battery"), Str{text.data(), text.size()}, pkt, n) == Result::Ok);
    auto expect = V.bytes("question.packet");
    CHECK_EQ(n, expect.size());
    CHECK(memcmp(pkt, expect.data(), n) == 0);
    CHECK_EQ(questionRef(ukey.data(), V.num("unit.unit_id"), V.num("question.fields.question_id")), V.num("question.ref"));

    // 200 bytes of text is the limit and still fits one packet.
    std::string longText(200, 'x');
    CHECK(sealQuestion(ukey.data(), 1, 1, "cs", 0, kBatteryUnknown, Str{longText.data(), 200}, pkt, n) == Result::Ok);
    CHECK(n <= kMaxPayload);
    longText.push_back('x');
    CHECK(sealQuestion(ukey.data(), 1, 1, "cs", 0, kBatteryUnknown, Str{longText.data(), 201}, pkt, n) == Result::TooLarge);

    // Authority-side opening (test only): the tampered vectors must fail authentication.
    auto open = [&](const std::vector<uint8_t> &p) {
        Header h;
        if (!parseHeader(B(p), h) || h.type != kQuestion)
            return false;
        uint8_t nonce[12] = {0};
        wr32(nonce, h.epoch);
        wr32(nonce + 4, h.msg_id);
        nonce[11] = 1;
        size_t ct = p.size() - kHeaderLen - kGcmTagLen;
        std::vector<uint8_t> pt(ct);
        return aes256GcmOpen(ukey.data(), nonce, Bytes(p.data(), kHeaderLen), Bytes(p.data() + kHeaderLen, ct), p.data() + p.size() - kGcmTagLen, pt.data()) &&
               std::string((char *)pt.data() + 4, ct - 4) == text && pt[3] == 87;
    };
    CHECK(open(expect));
    CHECK(!open(V.bytes("negative.question_tag_tampered.packet")));
    CHECK(!open(V.bytes("negative.question_header_tampered.packet")));

    QuestionLimiter lim;
    lim.configure(600, 3);
    CHECK_EQ(lim.waitSeconds(1000), 0);
    lim.record(1000);
    CHECK_EQ(lim.waitSeconds(1001), 599);
    CHECK_EQ(lim.waitSeconds(1600), 0);
    lim.record(1600);
    lim.record(2200);
    CHECK_EQ(lim.waitSeconds(2800), 86400 - 1800); // 3 per day used up; the first one frees at 1000 + 86400
    CHECK_EQ(lim.waitSeconds(1000 + 86400), 0);
}

// ------------------------------------------------------------------ the unit engine
struct Fixture {
    MemStorage storage;
    FakePlatform platform;
    RecListener listener;
    Unit *unit = nullptr;
    RootKey pinned = rootFromVectors("cz");
    Fixture() { boot(); }
    ~Fixture() { delete unit; }
    void boot()
    {
        delete unit;
        unit = new Unit(storage, platform, listener);
        unit->begin(&pinned, 1);
    }
    void provision(bool withClock = true)
    {
        if (withClock)
            platform.rtc = V.num("now");
        auto bundle = V.bytes("bundle.sealed");
        CHECK(unit->installBundle(B(bundle)) == Result::Ok);
        std::vector<uint8_t> seed = V.bytes("kem.unit_mlkem_coins"), xs = V.bytes("kem.unit_x25519_secret");
        seed.insert(seed.end(), xs.begin(), xs.end());
        CHECK(unit->kemBegin(seed.data()) == Result::Ok);
        uint8_t confirm[kKeyConfirmLen];
        CHECK(unit->kemFinish(V.bytes("kem.station_mlkem_ciphertext").data(), V.bytes("kem.station_x25519_public").data(), V.num("kem.unit_id"), confirm) == Result::Ok);
        CHECK(unit->setLanguage("cs"));
        CHECK(unit->lock() == Result::Ok);
    }
    Result feed(const std::string &key, std::vector<size_t> order = {})
    {
        size_t n = V.num(key + ".packets.#");
        if (order.empty())
            for (size_t i = 0; i < n; i++)
                order.push_back(i);
        Result r = Result::Internal;
        for (size_t i : order) {
            auto p = V.bytes(key + ".packets." + std::to_string(i));
            r = unit->onPacket(B(p));
        }
        return r;
    }
    std::string shownText(bool *fallback = nullptr, AlertInfo *infoOut = nullptr, size_t index = 0)
    {
        static uint8_t buf[kMaxSealedMessage];
        AlertInfo info;
        Alert a;
        if (!unit->alertAt(index, info, a, buf, sizeof(buf)))
            return "";
        Chosen c = chooseText(a, unit->language());
        if (fallback)
            *fallback = c.is_fallback;
        if (infoOut)
            *infoOut = info;
        return str(c.text);
    }
};

static void testProvisioning()
{
    Fixture f;
    CHECK(!f.unit->provisioned());
    uint32_t qid, wait;
    CHECK(f.unit->ask(Str{"x", 1}, 0, 0, qid, wait) == Result::NotProvisioned);
    CHECK(f.unit->lock() == Result::NotProvisioned);
    // An unprovisioned unit trusts only the pinned root: the PL alert is unknown to it.
    CHECK(f.feed("alerts.pl_only") == Result::UnknownKey);

    // A bundle signed by a root that is not pinned (here: a valid PL-signed bulletin posing as a bundle) is refused.
    auto notBundle = V.bytes("keys.pl.sealed");
    CHECK(f.unit->installBundle(B(notBundle)) == Result::Malformed);
    auto bundle = V.bytes("bundle.sealed");
    auto tampered = bundle;
    tampered[100] ^= 1;
    CHECK(f.unit->installBundle(B(tampered)) == Result::BadSignature);

    f.provision();
    CHECK(f.unit->provisioned());
    CHECK_EQ(f.unit->unitId(), V.num("unit.unit_id"));
    CHECK_EQ(f.unit->trust().rootCount(), 2);
    CHECK_EQ(f.unit->trust().keyCount(), 3);
    RadioConfig rc;
    CHECK(f.unit->radioConfig(rc));
    CHECK(strcmp(rc.channel_name, "OLZA") == 0);
    CHECK(memcmp(rc.channel_psk, V.bytes("bundle.fields.channel_psk").data(), 32) == 0);
    CHECK(rc.has_admin_key && !rc.router);
    // Locked: no second key agreement, no downgrade of the bundle.
    CHECK(f.unit->kemBegin() == Result::NotAuthorized);
    CHECK(f.unit->installBundle(B(bundle)) == Result::Duplicate);

    // Everything survives a reboot (and is verified again from flash).
    f.boot();
    CHECK(f.unit->provisioned());
    CHECK_EQ(f.unit->trust().keyCount(), 3);
    CHECK(strcmp(f.unit->language(), "cs") == 0);
    CHECK(f.unit->hasUnitKey());
    // Flash tampering with the stored bundle: the unit comes up with nothing trusted beyond the pinned root.
    f.storage.files["bundle"][200] ^= 1;
    f.boot();
    CHECK_EQ(f.unit->trust().rootCount(), 1);
}

static void testAlerts()
{
    Fixture f;
    f.provision();
    bool fb = false;
    CHECK(f.shownText() == "");

    CHECK(f.feed("alerts.pl_only") == Result::Ok);
    CHECK_EQ(f.listener.alerts.size(), 1);
    // The unit shows Czech; only Polish was sent: original with a note.
    CHECK(f.shownText(&fb) == V.str("alerts.pl_only.fields.texts.0.text"));
    CHECK(fb);
    char note[96];
    originalNote("cs", Str{"pl", 2}, note, sizeof(note));
    CHECK(std::string(note) == "originál PL · překlad nebyl odeslán");
    CHECK(f.feed("alerts.pl_only") == Result::Duplicate);

    // Two parts, arriving in reverse order, with a duplicate in between.
    CHECK(f.feed("alerts.pl_cs", {1, 1}) == Result::Duplicate);
    CHECK(f.feed("alerts.pl_cs", {0}) == Result::Ok);
    CHECK(f.shownText(&fb) == V.str("alerts.pl_cs.fields.texts.1.text"));
    CHECK(!fb);

    AlertInfo info;
    CHECK(f.feed("alerts.all_langs") == Result::Ok);
    CHECK(f.shownText(&fb, &info) == V.str("alerts.all_langs.fields.texts.1.text"));
    CHECK_EQ(info.severity, kDanger);
    CHECK(f.unit->setLanguage("en"));
    CHECK(f.shownText() == V.str("alerts.all_langs.fields.texts.2.text"));
    CHECK(f.unit->setLanguage("cs"));
    CHECK(!f.unit->setLanguage("C5"));

    // The Český Těšín centre (other root, other key) alerts as well; it is the newest.
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));
    CHECK_EQ(f.unit->alertCount(), 4);

    // CANCEL of all_langs by its own centre.
    CHECK(f.feed("cancel") == Result::Ok);
    CHECK_EQ(f.listener.cancelled.size(), 1);
    CHECK_EQ(f.listener.cancelled[0], V.num("alerts.all_langs.header.msg_id"));
    CHECK_EQ(f.unit->alertCount(), 3);
    // A late copy of the cancelled alert (e.g. a slow relay) must not bring it back, also after a reboot.
    auto late = V.bytes("alerts.all_langs.sealed");
    CHECK(f.unit->onSealed(B(late)) == Result::Duplicate);
    f.boot();
    CHECK(f.unit->onSealed(B(late)) == Result::Duplicate);
    CHECK_EQ(f.unit->alertCount(), 3);
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));

    // An alert that has expired is not shown any more (SPEC 5.4).
    f.platform.rtc = V.num("now") + 2 * 86400;
    CHECK(f.shownText() == "");
    CHECK_EQ(f.unit->validAlerts(), 0);
    CHECK_EQ(f.unit->alertCount(), 3); // kept until its place is needed: the clock may yet turn out to be wrong
}

static void testNegativeVectors()
{
    Fixture f;
    f.provision();
    CHECK(f.feed("alerts.pl_cs") == Result::Ok);
    for (const char *n : {"alert_bad_signature", "alert_body_tampered", "alert_header_msgid_tampered", "alert_signed_by_other_key", "alert_wrong_epoch",
                          "alert_revoked_key", "alert_out_of_scope", "alert_issued_before_key_validity", "alert_expired", "cancel_by_other_key",
                          "keys_forged_root", "keys_rollback"}) {
        auto s = V.bytes(std::string("negative.") + n + ".sealed");
        Result r = f.unit->onSealed(B(s));
        CHECK_MSG(V.str(std::string("negative.") + n + ".expect") == resultName(r), std::string(n) + " -> " + resultName(r));
    }
    CHECK_EQ(f.listener.alerts.size(), 1);
    CHECK_EQ(f.unit->alertCount(), 1); // the foreign CANCEL did not remove pl_cs
    CHECK_EQ(f.listener.cancelled.size(), 0);
    // Garbage of every length must be handled without crashing.
    std::vector<uint8_t> junk(300);
    for (size_t i = 0; i < junk.size(); i++)
        junk[i] = (uint8_t)(i * 37 + 11);
    for (size_t n = 0; n < junk.size(); n++) {
        junk[0] = 1;
        junk[1] = (uint8_t)(n % 8);
        f.unit->onPacket(Bytes(junk.data(), n));
        f.unit->onSealed(Bytes(junk.data(), n));
    }
}

static void testForgedParts()
{
    // An attacker races the real second part with a forged one carrying the same msg_id.
    for (int scenario = 0; scenario < 3; scenario++) {
        Fixture f;
        f.provision();
        auto p0 = V.bytes("alerts.pl_cs.packets.0"), p1 = V.bytes("alerts.pl_cs.packets.1");
        auto fake1 = p1, fake0 = p0, fake1b = p1;
        fake1[kHeaderLen + 3] ^= 0x55;
        fake0[kHeaderLen + 9] ^= 0x55;
        fake1b[kHeaderLen + 4] ^= 0x33;
        if (scenario == 0) { // forged last part first
            CHECK(f.unit->onPacket(B(fake1)) == Result::Incomplete);
            CHECK(f.unit->onPacket(B(p0)) == Result::BadSignature);
            CHECK(f.unit->onPacket(B(p1)) == Result::Ok);
        } else if (scenario == 1) { // forged first part first
            CHECK(f.unit->onPacket(B(fake0)) == Result::Incomplete);
            CHECK(f.unit->onPacket(B(p1)) == Result::BadSignature);
            CHECK(f.unit->onPacket(B(p0)) == Result::Ok);
        } else { // forgeries of both parts, and a second forgery replacing the first
            CHECK(f.unit->onPacket(B(fake1)) == Result::Incomplete);
            CHECK(f.unit->onPacket(B(fake0)) == Result::BadSignature);
            CHECK(f.unit->onPacket(B(p0)) == Result::BadSignature);
            CHECK(f.unit->onPacket(B(fake1b)) == Result::BadSignature);
            CHECK(f.unit->onPacket(B(p1)) == Result::Ok);
        }
        CHECK_EQ(f.listener.alerts.size(), 1);
        CHECK(f.shownText() == V.str("alerts.pl_cs.fields.texts.1.text"));
    }
    // A complete forgery is never shown.
    Fixture f;
    f.provision();
    auto s = V.bytes("negative.alert_body_tampered.sealed");
    std::vector<uint8_t> pkt(s.begin(), s.end());
    pkt[7] = 1;
    CHECK(f.unit->onPacket(B(pkt)) == Result::BadSignature);
    CHECK(f.shownText() == "");
}

static void testFaqAndQuestions()
{
    Fixture f;
    f.provision();
    std::string text = V.str("question.fields.text");
    uint32_t qid = 0, wait = 0;
    CHECK(f.unit->ask(Str{text.data(), text.size()}, 3, 87, qid, wait) == Result::Ok);
    CHECK_EQ(qid, 1);
    uint8_t out[kMaxPayload];
    size_t n = 0;
    uint32_t to = 0, id = 0;
    CHECK(f.unit->nextOutgoing(out, n, to, id));
    // A freshly provisioned unit's first question is, byte for byte, the published vector.
    auto expect = V.bytes("question.packet");
    CHECK_EQ(n, expect.size());
    CHECK(memcmp(out, expect.data(), n) == 0);
    CHECK_EQ(to, 0x43430011u);
    CHECK(f.unit->questionAt(0).state == QuestionState::Waiting);
    f.unit->markSent(id);
    CHECK(f.unit->questionAt(0).state == QuestionState::Sent);
    CHECK(!f.unit->nextOutgoing(out, n, to, id)); // repeat not due yet
    f.platform.uptime += 601;
    f.platform.rtc += 601;
    CHECK(f.unit->nextOutgoing(out, n, to, id));
    CHECK_EQ(to, 0x43430001u); // the repeat goes to the other crisis-centre radio
    f.unit->markSent(id);

    // Limits: 1 per 10 minutes (from the bundle).
    f.platform.rtc = V.num("now") + 10;
    CHECK(f.unit->ask(Str{"a", 1}, 0, kBatteryUnknown, qid, wait) == Result::RateLimited);
    CHECK(wait > 0 && wait <= 600);

    // The answer arrives as an FAQ entry for everybody; only this unit can tell it is its own.
    f.platform.rtc = V.num("now");
    CHECK(f.feed("faq") == Result::Ok);
    CHECK_EQ(f.listener.faqs.size(), 1);
    CHECK_EQ(f.listener.faqs[0].second, 1); // question id 1 answered
    CHECK(f.unit->questionAt(0).state == QuestionState::Answered);
    CHECK_EQ(f.unit->questionAt(0).faq_id, 9);
    CHECK(!f.unit->nextOutgoing(out, n, to, id));
    CHECK(f.feed("faq") == Result::Duplicate);
    static uint8_t buf[kMaxSealedMessage];
    Faq q;
    CHECK(f.unit->faqAt(0, q, buf, sizeof(buf)));
    ChosenFaq c = chooseFaq(q, "cs");
    CHECK(str(c.answer) == V.str("faq.fields.entries.0.answer"));
    CHECK(!c.is_fallback);
    c = chooseFaq(q, "de");
    CHECK(c.is_fallback && str(c.lang) == "cs");

    // Reboot: the FAQ, the question state and the nonce counter survive.
    f.boot();
    CHECK_EQ(f.unit->faqCount(), 1);
    CHECK(f.unit->questionAt(0).state == QuestionState::Answered);
    f.platform.rtc = V.num("now") + 700;
    CHECK(f.unit->ask(Str{"b", 1}, 0, kBatteryUnknown, qid, wait) == Result::Ok);
    CHECK_EQ(qid, 17); // ids are reserved in blocks of 16 before use: no nonce is ever reused
    // 10 per day.
    for (int i = 0; i < 8; i++) {
        f.platform.rtc += 601;
        CHECK(f.unit->ask(Str{"c", 1}, 0, kBatteryUnknown, qid, wait) == Result::Ok);
    }
    f.platform.rtc += 601;
    CHECK(f.unit->ask(Str{"d", 1}, 0, kBatteryUnknown, qid, wait) == Result::RateLimited);
    CHECK(wait > 3600);
    // A power cycle does not reset the limits.
    f.boot();
    CHECK(f.unit->ask(Str{"d", 1}, 0, kBatteryUnknown, qid, wait) == Result::RateLimited);
    // A flash that cannot be written must not hand out a question id (it is the nonce counter).
    Fixture g;
    g.provision();
    g.storage.fail_writes = true;
    CHECK(g.unit->ask(Str{"e", 1}, 0, kBatteryUnknown, qid, wait) == Result::Storage);
    g.storage.fail_writes = false;
    CHECK(g.unit->ask(Str{"e", 1}, 0, kBatteryUnknown, qid, wait) == Result::Ok);
    CHECK_EQ(qid, 1);

    // Power cut right after an FAQ entry was stored and before anything else was: the entry
    // is found again at boot, under its own id.
    Fixture w;
    w.provision();
    auto before = w.storage.files;
    CHECK(w.feed("faq") == Result::Ok);
    before["faq00"] = w.storage.files["faq00"];
    w.storage.files = before;
    w.boot();
    CHECK_EQ(w.unit->faqCount(), 1);
    CHECK(w.unit->faqAt(0, q, buf, sizeof(buf)));
    CHECK_EQ(q.faq_id, V.num("faq.fields.faq_id"));
    CHECK(w.feed("faq") == Result::Duplicate);
    // An entry that could not be stored is not counted.
    Fixture x;
    x.provision();
    x.storage.fail_writes = true;
    CHECK(x.feed("faq") == Result::Storage);
    CHECK_EQ(x.unit->faqCount(), 0);

    // FAQ capacity: 50 entries are kept.
    CHECK_EQ(kFaqCapacity, 50);
}

static void testRevocationAndTime()
{
    Fixture f;
    f.provision();
    CHECK(f.feed("alerts.pl_cs") == Result::Ok);
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    CHECK_EQ(f.unit->alertCount(), 2);
    // A new PL bulletin arrives over LoRa in 17 parts and no longer lists key 0x0201.
    CHECK(f.feed("keys.pl_next") == Result::Ok);
    CHECK_EQ(f.listener.keys.size(), 1);
    CHECK_EQ(f.unit->trust().serial(2), 6);
    CHECK_EQ(f.unit->alertCount(), 1); // the alert signed with the revoked key is gone
    CHECK(f.feed("alerts.pl_only") == Result::UnknownKey);
    CHECK(f.feed("keys.pl") == Result::Rollback);
    f.boot(); // the newer bulletin wins over the one inside the bundle
    CHECK_EQ(f.unit->trust().serial(2), 6);
    CHECK(f.feed("alerts.pl_only") == Result::UnknownKey);

    // No clock at all (no GPS, no phone): time only moves forward with authentic messages.
    Fixture g;
    g.provision(false);
    CHECK(g.unit->now() >= V.num("bundle.fields.issued_at"));
    CHECK(g.unit->now() < V.num("now"));
    CHECK(g.feed("alerts.pl_only") == Result::Ok); // issued 10 minutes "ago"
    CHECK(g.unit->now() >= V.num("alerts.pl_only.fields.issued_at"));
    auto expired = V.bytes("alerts.expired.sealed");
    CHECK(g.unit->onSealed(B(expired)) == Result::Expired);
    uint32_t before = g.unit->now();
    g.unit->tick();
    g.boot();
    CHECK(g.unit->now() >= before); // persisted: never falls back
    g.platform.uptime += 1000;
    CHECK(g.unit->now() >= before + 1000);
}

// ------------------------------------------------------------------ attacks found by the security review
// An alert of our own making, signed with an operational key of the test vectors, as one radio packet.
static std::vector<uint8_t> signedAlert(const std::string &centre, uint32_t msg_id, uint32_t issued_at, uint32_t expires_at, const std::string &text, uint8_t severity = kWarning,
                                        uint32_t report_window = 0)
{
    const std::string k = "operational." + centre;
    std::vector<uint8_t> body = {0x08, severity, 0x15, 0, 0, 0, 0, 0x1d, 0, 0, 0, 0, 0x2a, 2, 'c', 's', 0x32, (uint8_t)(text.size() + 6), 0x0a, 2, 'c', 's', 0x12, (uint8_t)text.size()};
    wr32(body.data() + 3, issued_at);
    wr32(body.data() + 8, expires_at);
    body.insert(body.end(), text.begin(), text.end());
    if (report_window) {
        body.push_back(0x38);
        for (; report_window > 127; report_window >>= 7)
            body.push_back((uint8_t)(report_window | 128));
        body.push_back((uint8_t)report_window);
    }
    Header h;
    h.type = kAlert;
    h.msg_id = msg_id;
    h.key_id = (uint16_t)V.num(k + ".key_id");
    h.epoch = V.num(k + ".epoch");
    std::vector<uint8_t> tbs(20);
    memcpy(tbs.data(), "HLv1-msg", 8);
    tbs[8] = h.version;
    tbs[9] = h.type;
    wr32(tbs.data() + 10, h.msg_id);
    wr16(tbs.data() + 14, h.key_id);
    wr32(tbs.data() + 16, h.epoch);
    tbs.insert(tbs.end(), body.begin(), body.end());
    uint8_t sig[64];
    Ed25519::sign(sig, V.bytes(k + ".secret").data(), V.bytes(k + ".public").data(), tbs.data(), tbs.size());
    std::vector<uint8_t> pkt(kHeaderLen);
    writeHeader(h, pkt.data());
    pkt.insert(pkt.end(), body.begin(), body.end());
    pkt.insert(pkt.end(), sig, sig + 64);
    return pkt;
}

static void testClockAndStolenKeys()
{
    // A key that may not alert this region cannot move the clock either.
    Fixture f;
    f.provision(false); // no RTC: the clock comes from signed messages alone
    uint32_t t = f.unit->now();
    auto foreign = V.bytes("negative.alert_out_of_scope.sealed");
    CHECK(f.unit->onSealed(B(foreign)) == Result::OutOfScope);
    CHECK_EQ(f.unit->now(), t);

    // A stolen key of this region dates its alert as late as the key is valid. Every genuine alert
    // then looks expired ...
    const uint32_t valid_to = V.num("keys.pl.fields.keys.0.valid_to");
    auto evil = signedAlert("cieszyn", 0x666, valid_to - 10, valid_to + 86400, "x");
    CHECK(f.unit->onPacket(B(evil)) == Result::Ok);
    CHECK(f.unit->now() >= valid_to - 10);
    CHECK(f.feed("alerts.tesin") == Result::Expired);
    // ... also after a restart ...
    f.unit->tick();
    f.boot();
    CHECK(f.unit->now() >= valid_to - 10);
    CHECK(f.feed("alerts.tesin") == Result::Expired);
    // ... until the bulletin that revokes the key arrives: the clock falls back to the root's time, and
    // the same alert, repeated by the crisis centre, is shown.
    CHECK(f.feed("keys.pl_next") == Result::Ok);
    CHECK_EQ(f.unit->now(), V.num("keys.pl_next.fields.issued_at"));
    CHECK_EQ(f.unit->alertCount(), 0);
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));
    // The corrected clock survives a restart.
    f.unit->tick();
    f.boot();
    CHECK(f.unit->now() < V.num("now") + 3600);

    // Without a revocation nothing changes: the newest authentic time counts, and it is kept.
    Fixture g;
    g.provision(false);
    CHECK(g.feed("alerts.tesin") == Result::Ok);
    CHECK(g.feed("keys.pl_next") == Result::Ok);
    CHECK(g.unit->now() >= V.num("keys.pl_next.fields.issued_at"));
    // The flash of an earlier version, with one time for all, is still read, and that version can read ours.
    g.unit->tick();
    const uint32_t kept = g.unit->now();
    CHECK_EQ(g.storage.files["state"].size(), 233);
    CHECK_EQ(rd32(g.storage.files["state"].data() + 1), kept);
    g.storage.files.erase("time");
    g.boot();
    CHECK_EQ(g.unit->now(), kept);

    // A key that is replaced in the ordinary way takes no time from the unit, as long as it has heard another
    // key that is still listed: five days have passed, and they stay passed.
    Fixture h;
    h.provision(false);
    CHECK(h.feed("alerts.tesin") == Result::Ok);   // key 0x0101
    CHECK(h.feed("alerts.pl_only") == Result::Ok); // key 0x0201, missing from the next bulletin
    h.platform.uptime += 5 * 86400;
    h.unit->tick();
    const uint32_t later = V.num("alerts.tesin.fields.issued_at") + 5 * 86400;
    CHECK(h.feed("keys.pl_next") == Result::Ok);
    CHECK(h.unit->now() >= later && h.unit->now() <= later + 60);
    h.unit->tick();
    h.boot();
    CHECK(h.unit->now() >= later && h.unit->now() <= later + 60);
}

// ------------------------------------------------------------------ which alerts are on the screen (SPEC 5.4)
static void testValidAlerts()
{
    const uint32_t now = V.num("now"), hour = 3600;
    AlertInfo info;

    // Two alerts are valid at the same time: both are shown, the newer one first.
    Fixture f;
    f.provision();
    auto danger = signedAlert("cieszyn", 1, now - 60, now + 6 * hour, "danger", kDanger);
    CHECK(f.unit->onPacket(B(danger)) == Result::Ok);
    f.platform.rtc = now + hour;
    auto water = signedAlert("cieszyn", 2, now + hour - 60, now + 2 * hour, "water", kInfo);
    CHECK(f.unit->onPacket(B(water)) == Result::Ok);
    CHECK_EQ(f.unit->validAlerts(), 2);
    CHECK(f.shownText() == "water");
    CHECK(f.shownText(nullptr, &info, 1) == "danger");
    CHECK_EQ(info.msg_id, 1);
    CHECK(f.shownText(nullptr, nullptr, 2) == "");
    CHECK(f.unit->alertInfo(1, info) && info.msg_id == 1 && info.severity == kDanger);
    CHECK(!f.unit->alertInfo(2, info));

    // The newer one expires. It disappears and leaves the danger alert, also after a restart.
    f.platform.rtc = now + 2 * hour;
    CHECK_EQ(f.unit->validAlerts(), 1);
    CHECK(f.shownText() == "danger");
    f.boot();
    CHECK(f.shownText() == "danger");
    // Then the other one, and the screen is empty.
    f.platform.rtc = now + 6 * hour;
    CHECK_EQ(f.unit->validAlerts(), 0);
    CHECK(f.shownText() == "");

    // Issued in the same second: both are there, each once.
    Fixture g;
    g.provision();
    auto a = signedAlert("cieszyn", 1, now - 60, now + hour, "a"), b = signedAlert("cieszyn", 2, now - 60, now + hour, "b");
    CHECK(g.unit->onPacket(B(a)) == Result::Ok);
    CHECK(g.unit->onPacket(B(b)) == Result::Ok);
    CHECK(g.shownText() == "b");
    CHECK(g.shownText(nullptr, nullptr, 1) == "a");

    // Short notices do not push a danger alert that is still valid out of flash.
    Fixture h;
    h.provision();
    CHECK(h.unit->onPacket(B(danger)) == Result::Ok);
    for (uint32_t i = 0; i < 6; i++) {
        auto n = signedAlert("cieszyn", 10 + i, now - 30 + i, now + 600, "notice" + std::to_string(i), kInfo);
        CHECK(h.unit->onPacket(B(n)) == Result::Ok);
        CHECK(h.shownText() == "notice" + std::to_string(i)); // a new one is always shown
    }
    CHECK_EQ(h.unit->alertCount(), kAlertSlots);
    h.platform.rtc = now + hour;
    h.boot();
    CHECK(h.shownText() == "danger");

    // Every place is taken by a valid danger alert: a new notice is shown, an old one that arrives late is not kept.
    Fixture k;
    k.provision();
    for (uint32_t i = 0; i < kAlertSlots; i++) {
        auto d = signedAlert("cieszyn", 20 + i, now - 100 + i, now + hour, "danger", kDanger);
        CHECK(k.unit->onPacket(B(d)) == Result::Ok);
    }
    auto late = signedAlert("cieszyn", 30, now - 200, now + hour, "notice", kInfo);
    CHECK(k.unit->onPacket(B(late)) == Result::Duplicate);
    auto fresh = signedAlert("cieszyn", 31, now - 10, now + hour, "notice", kInfo);
    CHECK(k.unit->onPacket(B(fresh)) == Result::Ok);
    CHECK(k.shownText() == "notice");
    CHECK_EQ(k.unit->validAlerts(), kAlertSlots);
}

// A unit without a clock of its own must not wake up in the past and show an alert that is long over.
static void testClockAcrossRestart()
{
    const uint32_t now = V.num("now"), hour = 3600;
    Fixture f;
    f.provision(false);
    f.platform.keepsCounting = true;
    auto a = signedAlert("cieszyn", 1, now, now + 2 * hour, "water");
    CHECK(f.unit->onPacket(B(a)) == Result::Ok);
    f.unit->tick();
    f.platform.uptime += hour; // on
    f.boot();                  // restarts
    CHECK(f.unit->now() >= now + hour && f.unit->now() < now + hour + 60);
    CHECK(f.shownText() == "water");
    f.platform.uptime += 2 * hour; // the battery was empty, and the unit slept
    f.boot();
    CHECK(f.unit->now() >= now + 3 * hour && f.unit->now() < now + 3 * hour + 60);
    CHECK(f.shownText() == "");
    f.boot(); // counted once, not at every start
    CHECK(f.unit->now() < now + 3 * hour + 60);

    // Without power nothing counts. The clock falls back to what is in flash: at most six hours, however long ago
    // the last message came.
    Fixture g;
    g.provision(false);
    CHECK(g.unit->onPacket(B(a)) == Result::Ok);
    for (uint32_t m = 0; m < 3 * 24 * 60; m++) {
        g.platform.uptime += 60;
        g.unit->tick();
    }
    g.boot();
    CHECK(g.unit->now() > now + (3 * 24 - 6) * hour - 120);
    CHECK(g.shownText() == "");

    // Time that has passed while the unit was off does not make a stolen key's time stick.
    Fixture h;
    h.provision(false);
    h.platform.keepsCounting = true;
    const uint32_t valid_to = V.num("keys.pl.fields.keys.0.valid_to");
    auto evil = signedAlert("cieszyn", 0x666, valid_to - 10, valid_to + 86400, "x");
    CHECK(h.unit->onPacket(B(evil)) == Result::Ok);
    h.unit->tick();
    h.platform.uptime += hour;
    h.boot();
    CHECK(h.unit->now() >= valid_to - 10 + hour);
    CHECK(h.feed("keys.pl_next") == Result::Ok);
    CHECK_EQ(h.unit->now(), V.num("keys.pl_next.fields.issued_at"));
}

// A damaged record in flash claims a question longer than a packet.
static void testDamagedQuestion()
{
    Fixture f;
    f.provision();
    uint32_t qid = 0, wait = 0, to = 0;
    CHECK(f.unit->ask(Str{"voda?", 5}, 2, 80, qid, wait) == Result::Ok);
    auto &file = f.storage.files["quest"];
    CHECK(file.size() > 23);
    file[1 + 22] = 255;
    f.boot();
    struct {
        uint8_t out[kMaxPayload];
        uint8_t guard[64];
    } t;
    memset(&t, 0x5a, sizeof(t));
    size_t n = 0;
    CHECK(!f.unit->nextOutgoing(t.out, n, to, qid)); // dropped, not sent
    size_t overwritten = 0;
    for (uint8_t g : t.guard)
        overwritten += g != 0x5a;
    CHECK_EQ(overwritten, 0);
}

static void testBulletinUnderAttack()
{
    const std::string k = "keys.pl_next";
    const size_t parts = V.num(k + ".packets.#");
    auto part = [&](size_t i) { return V.bytes(k + ".packets." + std::to_string(i)); };
    // Forged packets with other msg_ids between the authentic ones: the bulletin in progress stays.
    // Two for every authentic packet change nothing; four, which is more than fits on the air, only delay it.
    for (uint32_t forged : {1u, 2u, 4u}) {
        Fixture f;
        f.provision();
        Result r = Result::Internal;
        int broadcasts = 0;
        for (; broadcasts < 10 && r != Result::Ok; broadcasts++)
            for (size_t i = 0; i < parts && r != Result::Ok; i++) {
                auto p = part(i), fake = p;
                r = f.unit->onPacket(B(p));
                for (uint32_t other = 1; other <= forged && r != Result::Ok; other++) {
                    wr32(fake.data() + 2, 0x70000000u + (uint32_t)(broadcasts * parts + i) * 8 + other);
                    CHECK(f.unit->onPacket(B(fake)) == Result::Incomplete);
                }
            }
        CHECK(r == Result::Ok);
        CHECK(forged > 2 || broadcasts == 1);
        CHECK_EQ(f.unit->trust().serial(2), 6);
    }
    // Copies with a flipped bit arrive before the authentic parts, for several parts at once.
    {
        Fixture f;
        f.provision();
        Result r = Result::Internal;
        for (size_t i = 0; i < parts; i++) {
            auto p = part(i), fake = p;
            if (i == 0 || i == 5 || i == 11 || i + 1 == parts) {
                fake[kHeaderLen + 20] ^= 4;
                r = f.unit->onPacket(B(fake));
                CHECK(r == Result::Incomplete || r == Result::BadSignature);
            }
            r = f.unit->onPacket(B(p));
        }
        CHECK(r == Result::Ok);
        CHECK_EQ(f.unit->trust().serial(2), 6);
    }
    // The other way round: every part was heard before the flipped copies.
    {
        Fixture f;
        f.provision();
        auto last = part(parts - 1), fake = part(3);
        for (size_t i = 0; i + 1 < parts; i++)
            CHECK(f.unit->onPacket(B(part(i))) == Result::Incomplete);
        fake[kHeaderLen] ^= 1;
        CHECK(f.unit->onPacket(B(fake)) == Result::Incomplete);
        CHECK(f.unit->onPacket(B(last)) == Result::Ok);
    }
    // One flipped part and the authentic one lost: the next broadcast, an hour later, repairs it.
    {
        Fixture f;
        f.provision();
        for (size_t i = 0; i < parts; i++) {
            auto p = part(i);
            if (i == 7)
                p[kHeaderLen + 1] ^= 1;
            CHECK(f.unit->onPacket(B(p)) == (i + 1 < parts ? Result::Incomplete : Result::BadSignature));
        }
        f.platform.uptime += 3600;
        f.unit->tick();
        CHECK(f.unit->onPacket(B(part(7))) == Result::Ok);
    }
    // Parts missed in one broadcast are filled in by the next.
    {
        Fixture f;
        f.provision();
        for (size_t i = 0; i < parts; i += 2)
            f.unit->onPacket(B(part(i)));
        f.platform.uptime += 6 * 3600;
        f.unit->tick();
        Result r = Result::Internal;
        for (size_t i = 1; i < parts; i += 2)
            r = f.unit->onPacket(B(part(i)));
        CHECK(r == Result::Ok);
    }
    // Complete forgeries do not occupy the space for bulletins.
    {
        Fixture f;
        f.provision();
        for (uint32_t other = 1; other <= Reassembler::kKeySlots; other++)
            for (size_t i = 0; i < parts; i++) {
                auto fake = part(i);
                wr32(fake.data() + 2, 0x70000000u + other);
                fake[kHeaderLen] ^= 1;
                f.unit->onPacket(B(fake));
            }
        CHECK(f.feed(k) == Result::Ok);
    }
    // The memory for bulletins is bounded, however many versions of a part somebody sends ...
    {
        Reassembler r;
        Header h;
        h.type = kKeys;
        h.parts = kMaxPartsRoot;
        uint8_t chunk[kMaxChunk] = {0};
        int slot;
        for (h.msg_id = 1; h.msg_id <= Reassembler::kKeySlots; h.msg_id++)
            for (h.part = 0; h.part < h.parts; h.part++)
                for (chunk[0] = 0; chunk[0] < 5; chunk[0]++)
                    r.add(h, Bytes(chunk, sizeof(chunk)), 1, slot);
        CHECK_EQ(r.active(), Reassembler::kKeySlots);
        CHECK_EQ(r.chunksHeld(true), 2 * Reassembler::kKeyChunks);
        CHECK_EQ(r.chunksHeld(false), 0);
    }
    // ... and with none left for second copies, the newest copy of a part still counts.
    {
        Fixture f;
        f.provision();
        std::vector<uint8_t> big(kHeaderLen + kMaxChunk, 0x55);
        Header h;
        h.type = kKeys;
        h.key_id = 2;
        h.epoch = 99;
        h.parts = kMaxPartsRoot;
        for (h.msg_id = 1; h.msg_id < Reassembler::kKeySlots; h.msg_id++)
            for (h.part = 0; h.part + 1 < h.parts; h.part++) {
                writeHeader(h, big.data());
                CHECK(f.unit->onPacket(B(big)) == Result::Incomplete);
            }
        Result r = Result::Internal;
        for (size_t i = 0; i < parts; i++) {
            auto p = part(i), fake = p;
            fake[kHeaderLen + 9] ^= 2;
            CHECK(f.unit->onPacket(B(fake)) != Result::Ok);
            r = f.unit->onPacket(B(p));
        }
        CHECK(r == Result::Ok);
        CHECK_EQ(f.unit->trust().serial(2), 6);
    }
    // A short alert takes three flipped copies of each part before the authentic one.
    {
        Fixture f;
        f.provision();
        Result r = Result::Internal;
        for (size_t i = 0; i < 2; i++) {
            auto p = V.bytes("alerts.pl_cs.packets." + std::to_string(i));
            for (uint8_t bit = 1; bit <= 4; bit <<= 1) {
                auto fake = p;
                fake[kHeaderLen + 30] ^= bit;
                CHECK(f.unit->onPacket(B(fake)) != Result::Ok);
            }
            r = f.unit->onPacket(B(p));
        }
        CHECK(r == Result::Ok);
        CHECK(f.shownText() == V.str("alerts.pl_cs.fields.texts.1.text"));
    }
}

static void testVerifiedRelay()
{
    const uint32_t bc = 0xffffffffu, from = 0x43430001u;
    Fixture f;
    f.provision();
    f.platform.uptime = 10000;
    auto old = V.bytes("alerts.all_langs.packets.0"), p0 = V.bytes("alerts.pl_cs.packets.0"), p1 = V.bytes("alerts.pl_cs.packets.1");
    int passed = 0;
    for (int i = 0; i < 100; i++) // somebody repeats a recorded packet
        passed += f.unit->mayRelay(B(old), from, bc, true, 0);
    CHECK_EQ(passed, 40);
    // The first part of a new alert cannot be verified yet, so it has to wait.
    CHECK(f.unit->onPacket(B(p0)) == Result::Incomplete);
    CHECK(!f.unit->mayRelay(B(p0), from, bc, true, 0));
    // With the second part the alert verifies, and both parts may go, a few times each.
    CHECK(f.unit->onPacket(B(p1)) == Result::Ok);
    for (int i = 0; i < VerifiedRelay::kRelaysPerPart; i++) {
        CHECK(f.unit->mayRelay(B(p1), from, bc, true, 80)); // also when the air time is nearly used up
        CHECK(f.unit->mayRelay(B(p0), from, bc, true, 80));
    }
    CHECK(!f.unit->mayRelay(B(p1), from, bc, true, 80));
    // A forged part that borrows the msg_id of the verified alert gets nothing out of it.
    Fixture g;
    g.provision();
    g.platform.uptime = 10000;
    CHECK(g.feed("alerts.pl_cs") == Result::Ok);
    auto fake = p1;
    fake[kHeaderLen + 2] ^= 1;
    CHECK(!g.unit->mayRelay(B(fake), from, bc, true, 80));
    CHECK(g.unit->mayRelay(B(p1), from, bc, true, 80));
    // Whoever holds a stolen key can sign as many alerts as he likes. They verify, but they do not get the
    // whole air time either.
    {
        Fixture s;
        s.provision();
        s.platform.uptime = 10000;
        int relayed = 0;
        for (uint32_t i = 0; i < 60; i++) {
            auto evil = signedAlert("cieszyn", 0x9000 + i, V.num("now") + i, V.num("now") + 3600, "x");
            CHECK(s.unit->onPacket(B(evil)) == Result::Ok);
            relayed += s.unit->mayRelay(B(evil), from, bc, true, 80);
        }
        CHECK_EQ(relayed, 24);
        s.platform.uptime += 600;
        auto next = signedAlert("cieszyn", 0x9999, V.num("now") + 99, V.num("now") + 3600, "y");
        CHECK(s.unit->onPacket(B(next)) == Result::Ok);
        CHECK(s.unit->mayRelay(B(next), from, bc, true, 80)); // ten minutes later there is room again
    }
    // Unverified packets stop when the air time runs short, and start again when it does not.
    CHECK(!g.unit->mayRelay(B(old), from, bc, true, 80));
    CHECK(g.unit->mayRelay(B(old), from, bc, true, 0));
    // A flood of key bulletins or FAQ entries leaves the budget for alerts alone.
    auto keys = V.bytes("keys.pl_next.packets.3"), faq = V.bytes("faq.packets.0");
    for (int i = 0; i < 100; i++) {
        g.unit->shouldRelay(B(keys), from, bc, true);
        g.unit->shouldRelay(B(faq), from, bc, true);
    }
    CHECK(!g.unit->shouldRelay(B(keys), from, bc, true));
    CHECK(!g.unit->shouldRelay(B(faq), from, bc, true));
    CHECK(g.unit->shouldRelay(B(old), from, bc, true));
    // Nothing that may not be relayed at all gets through on this way.
    auto q = V.bytes("question.packet");
    CHECK(!g.unit->mayRelay(B(q), from, 0x12345678u, false, 0));
    CHECK(g.unit->mayRelay(B(q), from, 0x43430001u, false, 0));
    CHECK(!g.unit->mayRelay(B(q), from, 0x43430001u, false, 80));
}

static void testStorageTampering()
{
    // The alert on screen is verified again every time it is read from flash.
    Fixture f;
    f.provision();
    CHECK(f.feed("alerts.pl_only") == Result::Ok);
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    auto files = f.storage.files;
    f.storage.files["alert1"][60] ^= 1;
    CHECK(f.shownText() == V.str("alerts.pl_only.fields.texts.0.text")); // the older one, which is intact
    f.storage.files["alert1"] = files["alert0"]; // authentic, but not the alert that belongs there
    CHECK(f.shownText() == V.str("alerts.pl_only.fields.texts.0.text"));
    f.storage.files["alert0"][60] ^= 1;
    CHECK(f.shownText() == "");
    f.storage.files = files;
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));

    // The question counter is the nonce counter. When it is lost, the unit must not count from 1 again.
    for (int damage = 0; damage < 3; damage++) {
        Fixture g;
        g.provision();
        uint32_t first = 0, again = 0, wait = 0;
        CHECK(g.unit->ask(Str{"a", 1}, 0, 0, first, wait) == Result::Ok);
        CHECK_EQ(first, 1);
        if (damage == 0)
            g.storage.files.erase("state");
        else if (damage == 1)
            g.storage.files["state"].resize(20);
        else
            wr32(g.storage.files["state"].data() + 5, 0);
        g.boot();
        g.platform.rtc += 700;
        CHECK(g.unit->ask(Str{"b", 1}, 0, 0, again, wait) == Result::Ok);
        CHECK(again >= 0x01000000u && again < 0x80000000u);
        g.boot(); // from here on it is counted and stored as usual
        g.platform.rtc += 700;
        uint32_t third = 0;
        CHECK(g.unit->ask(Str{"c", 1}, 0, 0, third, wait) == Result::Ok);
        CHECK_EQ(third, again + 16);
    }
}

static void testIssuedNote()
{
    auto note = [](const char *lang, uint32_t t) {
        char b[48];
        size_t n = timeNote(Ui::Issued, lang, t, b, sizeof(b));
        CHECK_EQ(n, strlen(b));
        return std::string(b);
    };
    CHECK_MSG(note("cs", 1798131420) == "Vydáno 24.12.2026 17:57", note("cs", 1798131420));
    CHECK_MSG(note("pl", 1782907200) == "Wydano 1.7.2026 14:00", note("pl", 1782907200)); // summer time
    CHECK_MSG(note("en", 1774745999) == "Issued 29.3.2026 1:59", note("en", 1774745999)); // the last second of winter time
    CHECK_MSG(note("en", 1774746000) == "Issued 29.3.2026 3:00", note("en", 1774746000));
    CHECK_MSG(note("en", 1792889999) == "Issued 25.10.2026 2:59", note("en", 1792889999)); // the last second of summer time
    CHECK_MSG(note("en", 1792890000) == "Issued 25.10.2026 2:00", note("en", 1792890000));
    CHECK_MSG(note("en", 1798759800) == "Issued 1.1.2027 0:30", note("en", 1798759800));   // another year in local time
    CHECK_MSG(note("en", 1835391600) == "Issued 29.2.2028 0:00", note("en", 1835391600));  // leap day
    char small[8];
    CHECK_EQ(timeNote(Ui::Issued, "cs", 1798131420, small, sizeof(small)), 7);
    char until[48];
    timeNote(Ui::ValidUntil, "pl", 1798131420, until, sizeof(until));
    CHECK(std::string(until) == "Ważne do 24.12.2026 17:57");
    // Every predefined question that is offered has a text in every language, and medical help is not offered.
    for (const char *lang : {"cs", "pl", "en"}) {
        for (uint8_t c = 0; c <= kQuestionCategories + 1; c++) {
            const bool offered = c >= 2 && c <= 5;
            CHECK_EQ(categoryLabel(c, lang)[0] != 0, offered);
            CHECK_EQ(categoryQuestion(c, lang)[0] != 0, offered);
        }
    }
    CHECK(std::string(categoryQuestion(2, "cs")) == "Kde je pitná voda a jídlo?"); // the numbers have not moved
    CHECK(lineSafe('\n') == ' ' && lineSafe('\r') == ' ' && lineSafe('\0') == ' ' && lineSafe(0x7f) == ' ');
    CHECK(lineSafe('a') == 'a' && lineSafe((char)0xc4) == (char)0xc4); // UTF-8 stays as it is
}

static void testRelayPolicy()
{
    Fixture f;
    f.provision();
    const uint32_t bc = 0xffffffffu, hq = 0x43430001u, someone = 0x12345678u;
    auto alert = V.bytes("alerts.pl_cs.packets.0"), q = V.bytes("question.packet"), keys = V.bytes("keys.pl_next.packets.3");
    auto forged = V.bytes("negative.alert_body_tampered.sealed");
    forged[7] = 1;
    RelayPolicy &rp = f.unit->relay();
    CHECK(rp.permitted(B(alert), bc, true));
    CHECK(rp.permitted(B(keys), bc, true));
    CHECK(rp.permitted(B(forged), bc, true)); // relayed (cannot be verified per part) ...
    CHECK(f.unit->onPacket(B(forged)) == Result::BadSignature); // ... but never shown
    CHECK(!rp.permitted(B(alert), someone, false)); // authority packets are broadcasts
    CHECK(rp.permitted(B(q), hq, false));
    CHECK(!rp.permitted(B(q), someone, false)); // a "question" to anybody else is user-to-user traffic
    CHECK(!rp.permitted(B(q), bc, true));
    auto bundleLike = alert;
    bundleLike[1] = kBundle;
    CHECK(!rp.permitted(B(bundleLike), bc, true));
    auto badPart = alert;
    badPart[6] = 5; // part >= parts
    CHECK(!rp.permitted(B(badPart), bc, true));
    auto shortFirst = alert;
    shortFirst.resize(100); // a non-final part must be full
    CHECK(!rp.permitted(B(shortFirst), bc, true));
    const uint8_t text[] = "hello neighbour";
    CHECK(!rp.permitted(Bytes(text, sizeof(text)), bc, true));

    // Per source: 6 relayed questions per hour.
    f.platform.uptime = 10000;
    for (int i = 0; i < 6; i++)
        CHECK(f.unit->shouldRelay(B(q), 0xaaaa0001, hq, false));
    CHECK(!f.unit->shouldRelay(B(q), 0xaaaa0001, hq, false));
    CHECK(f.unit->shouldRelay(B(q), 0xaaaa0002, hq, false));
    f.platform.uptime += 3601;
    CHECK(f.unit->shouldRelay(B(q), 0xaaaa0001, hq, false));
    // Spoofing many source ids runs into the global question budget.
    int passed = 0;
    for (uint32_t i = 0; i < 200; i++)
        passed += f.unit->shouldRelay(B(q), 0xbbbb0000 + i, hq, false);
    CHECK(passed <= 20);
    // Authority-type packets: a flood of forgeries is cut off by the global budget.
    passed = 0;
    for (int i = 0; i < 500; i++)
        passed += f.unit->shouldRelay(B(alert), someone, bc, true);
    CHECK_EQ(passed, 40);
    f.platform.uptime += 3600;
    passed = 0;
    for (int i = 0; i < 500; i++)
        passed += f.unit->shouldRelay(B(alert), someone, bc, true);
    CHECK_EQ(passed, 40); // refilled to the burst size, not beyond

    // Reports: only to a crisis centre. Receipts: only as a broadcast, and only from one.
    auto status = V.bytes("status.packet"), receipt = V.bytes("receipt.packet");
    CHECK(rp.permitted(B(status), hq, false));
    CHECK(!rp.permitted(B(status), someone, false));
    CHECK(!rp.permitted(B(status), bc, true));
    CHECK(rp.permitted(B(receipt), bc, true));
    CHECK(!rp.permitted(B(receipt), hq, false));
    CHECK(!rp.permitted(B(V.bytes("negative.receipt_cut_short.packet")), bc, true));
    CHECK(f.unit->shouldRelay(B(receipt), hq, bc, true));
    CHECK(!f.unit->shouldRelay(B(receipt), someone, bc, true));
    // Whatever they use up is not missing for the others, and a unit that has gone wrong is cut off.
    f.platform.uptime += 7200;
    for (int i = 0; i < 12; i++)
        CHECK(f.unit->shouldRelay(B(status), 0xcccc0001, hq, false));
    CHECK(!f.unit->shouldRelay(B(status), 0xcccc0001, hq, false));
    passed = 0;
    for (uint32_t i = 0; i < 500; i++)
        passed += f.unit->shouldRelay(B(status), 0xdddd0000 + i, hq, false);
    CHECK_EQ(passed, 60 - 12);
    passed = 0;
    for (int i = 0; i < 500; i++)
        passed += f.unit->shouldRelay(B(receipt), hq, bc, true);
    CHECK_EQ(passed, 20);
    CHECK(f.unit->shouldRelay(B(q), 0xcccc0001, hq, false));
    passed = 0;
    for (int i = 0; i < 500; i++)
        passed += f.unit->shouldRelay(B(alert), someone, bc, true);
    CHECK_EQ(passed, 40);
    // When the air time runs short, they are the first to stop.
    f.platform.uptime += 7200;
    CHECK(f.unit->mayRelay(B(status), 0xcccc0002, hq, false, 50));
    CHECK(f.unit->mayRelay(B(receipt), hq, bc, true, 50));
    CHECK(!f.unit->mayRelay(B(status), 0xcccc0002, hq, false, 51));
    CHECK(!f.unit->mayRelay(B(receipt), hq, bc, true, 51));
    CHECK(f.unit->mayRelay(B(q), 0xcccc0002, hq, false, 75));
    CHECK(f.unit->mayRelay(B(alert), someone, bc, true, 75));
    CHECK(!f.unit->mayRelay(B(alert), someone, bc, true, 76));
}

// ------------------------------------------------------------------ reports to the crisis centre
static void testStatusCodec()
{
    auto key = V.bytes("unit.key");
    const uint32_t unit = V.num("unit.unit_id");
    for (const std::string name : {"status", "status_alert"}) {
        const std::string k = name + ".fields";
        Status s;
        s.reason = (uint8_t)V.num(k + ".reason");
        s.router = V.raw(k + ".router") == "true";
        s.health.battery = (uint8_t)V.num(k + ".battery");
        s.health.external_power = V.raw(k + ".external_power") == "true";
        s.n_alerts = V.num(k + ".alerts.#");
        for (size_t i = 0; i < s.n_alerts; i++) {
            s.alerts[i].msg_id = V.num(k + ".alerts." + std::to_string(i) + ".msg_id");
            s.alerts[i].state = (uint8_t)V.num(k + ".alerts." + std::to_string(i) + ".state");
        }
        if (name == "status") {
            const std::string d = k + ".details.";
            s.health.version = V.num(d + "version_packed");
            s.uptime_s = V.num(d + "uptime_h") * 3600 + 1800;
            s.starts = (uint16_t)V.num(d + "starts");
            s.crashes = (uint8_t)V.num(d + "crashes");
            s.health.restart = (RestartReason)V.num(d + "restart_reason");
            s.health.error = (uint8_t)V.num(d + "error");
            s.refused = (uint8_t)V.num(d + "refused");
            s.refused_why = (uint8_t)V.num(d + "refused_why");
            s.health.hops = (uint8_t)V.num(d + "hops");
            s.health.snr = (int8_t)V.num(d + "snr");
            s.health.rssi = (int16_t)V.num(d + "rssi");
            s.health.heard_at = s.uptime_s - V.num(d + "silent_min") * 60 - 59;
            s.bulletin = V.num(d + "bulletin");
        }
        uint8_t plain[kStatusMax], pkt[kMaxPayload];
        size_t n = 0;
        CHECK(sealStatus(key.data(), unit, V.num(k + ".report_id"), Bytes(plain, encodeStatus(s, plain)), pkt, n) == Result::Ok);
        CHECK_HEX(pkt, n, V.raw(name + ".packet"));
    }
    Version v;
    parseVersion("0.0.4", 5, v);
    CHECK_EQ(packVersion(v), V.num("status.fields.details.version_packed"));
    CHECK(openStatus(V.bytes("status.packet"), key).ok);
    CHECK(!openStatus(V.bytes("negative.status_tag_tampered.packet"), key).ok);
    CHECK_EQ(receiptRef(key.data(), kQuestion, unit, 1), V.num("receipt.refs.0"));
    CHECK_EQ(receiptRef(key.data(), kStatus, unit, 1), V.num("receipt.refs.1"));
    CHECK_EQ(receiptRef(key.data(), kStatus, unit, 2), V.num("receipt.refs.2"));
    CHECK(receiptRef(key.data(), kQuestion, unit, 1) != questionRef(key.data(), unit, 1)); // a receipt must not lead to the FAQ entry

    // Values at the edges.
    Status s;
    s.n_alerts = kStatusAlerts;
    s.router = true;
    s.uptime_s = 0xffffffff;
    s.health.heard_at = 1;
    s.health.rssi = -300;
    s.health.snr = -128;
    uint8_t plain[kStatusMax];
    CHECK_EQ(encodeStatus(s, plain), kStatusMax);
    CHECK(kHeaderLen + kStatusMax + kGcmTagLen <= kMaxPayload);
    CHECK_EQ(plain[3], 2);
    const uint8_t *d = plain + 5 + 5 * kStatusAlerts;
    CHECK_EQ(rd16(d + 4), 0xffff);  // hours
    CHECK_EQ(d[14], 0x80);          // SNR
    CHECK_EQ(d[15], 255);           // RSSI
    CHECK_EQ(rd16(d + 16), 0xffff); // silent
    s.health = Health();
    encodeStatus(s, plain);
    CHECK(plain[2] == kBatteryUnknown && d[13] == kHopsUnknown && rd16(d + 16) == 0xffff);

    // The two fields that set how often units report.
    Alert a;
    auto body = V.bytes("alerts.with_window.body");
    CHECK(decodeAlert(B(body), a));
    CHECK_EQ(a.report_window_s, V.num("alerts.with_window.fields.report_window_s"));
    auto plainAlert = V.bytes("alerts.pl_only.body"), odd = plainAlert;
    CHECK(decodeAlert(B(plainAlert), a));
    CHECK_EQ(a.report_window_s, 0);
    for (uint8_t b : {0x38, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01}) // 2^35 or so: no reason not to show an alert
        odd.push_back(b);
    CHECK(decodeAlert(B(odd), a));
    CHECK_EQ(a.report_window_s, 0);
}

#define CHECK_IN(value, min, max)                                                                                                \
    do {                                                                                                                         \
        const uint32_t _v = (value), _min = (min), _max = (max);                                                                 \
        CHECK_MSG(_v >= _min && _v <= _max, std::to_string(_v) + " is not in " + std::to_string(_min) + ".." + std::to_string(_max)); \
    } while (0)

static void testReportSchedule()
{
    const uint32_t H = 3600, off = kReportsOff;
    uint32_t earliest = off, latest = 0;
    for (int round = 0; round < 400; round++) {
        // Regular: soon after the start, sooner again while nobody confirms, then about once a day.
        ReportSchedule s;
        s.configure(0);
        uint32_t t = 1000;
        CHECK_EQ(s.next(t), off);
        s.start(t, true);
        CHECK_EQ(s.due(t), 0);
        const uint32_t steps[][2] = {{60, 600}, {H, 3 * H / 2}, {4 * H, 6 * H}, {18 * H, 30 * H}, {H, 3 * H / 2}};
        for (auto &step : steps) {
            CHECK_IN(s.next(t), step[0], step[1]);
            t += s.next(t);
            CHECK_EQ(s.due(t), &step == &steps[0] ? kStatusFirst : kStatusRegular);
            s.sent(t, s.due(t));
            CHECK_EQ(s.due(t), 0);
        }
        s.received(t + 40);
        CHECK_IN(s.next(t), 18 * H, 30 * H);
        const uint32_t planned = s.next(t);
        s.received(t + 50); // heard again
        CHECK_EQ(s.next(t), planned);
        s.start(t, false); // an ordinary restart: maybe all units at once, after a power cut
        CHECK_IN(s.next(t), 60, 60 + 6 * H);

        // After an alert: one report in each period, each period twice as long as the one before.
        ReportSchedule a;
        a.configure(0);
        t = 5000;
        a.alert(t, 0);
        uint32_t from = 15, to = 1800, reports = 0;
        for (; a.next(t) != off; reports++) {
            const uint32_t at = t + a.next(t), old = t - 5000;
            CHECK_IN(at - 5000, from, to + to / 16);
            CHECK(at - t <= (old > 1800 ? old : 1800) * 9 / 8); // so long at most until the centre learns of a confirmation
            CHECK_EQ(a.due(at), kStatusAlert);
            if (reports == 0) {
                earliest = at < earliest ? at : earliest;
                latest = at > latest ? at : latest;
            }
            a.sent(at, kStatusAlert);
            t = at;
            from = to;
            to *= 2;
        }
        CHECK_EQ(reports, 7); // up to 16 to 32 hours; then the regular ones do
        // The alert ends before its two first reports have gone out: they still do.
        a.alert(t, 600);
        a.noAlert();
        t += a.next(t);
        CHECK_EQ(a.due(t), kStatusAlert);
        a.sent(t, kStatusAlert);
        a.noAlert();
        t += a.next(t);
        CHECK_EQ(a.due(t), kStatusAlert);
        a.sent(t, kStatusAlert);
        CHECK(a.next(t) != off);
        a.noAlert();
        CHECK_EQ(a.next(t), off);
        // The radio was busy for a long time: the missed periods are not made up for.
        a.alert(100000, 1800);
        a.postpone(100000 + 1800, 3200);
        CHECK_EQ(a.next(105000), 0);
        a.sent(105000, kStatusAlert);
        CHECK_IN(105000 + a.next(105000), 105001, 100000 + 2 * 7200);
        // A second alert: the report that is planned already covers it.
        ReportSchedule b;
        b.configure(0);
        b.alert(1000, 100);
        const uint32_t first = 1000 + b.next(1000);
        b.alert(1010, 86400);
        CHECK(1010 + b.next(1010) <= first);
        b.sent(first, kStatusAlert);
        CHECK_IN(first + b.next(first), 1010 + 86400, 1010 + 2 * 86400 + 5400);
    }
    CHECK(earliest < 5000 + 200 && latest > 5000 + 1600); // spread over the whole window

    ReportSchedule s;
    s.configure(off);
    s.start(100, true);
    s.alert(100, 60);
    CHECK(!s.on() && s.next(100) == off && s.due(1000000) == 0);
    s.configure(1); // no unit reports more often than every ten minutes or so
    s.start(100, false);
    s.sent(100, kStatusRegular);
    CHECK_IN(s.next(100), 450, 750);
    ReportSchedule w;
    w.configure(0);
    w.alert(100, off); // the centre does not want to know about this one
    CHECK_EQ(w.next(100), off);
    w.alert(100, 1);
    CHECK_IN(w.next(100), 15, 60);
}

// Lets time pass until the unit has a report to send. Returns the seconds, or `limit` when there is none.
static uint32_t untilReport(Fixture &f, uint32_t limit, std::vector<uint8_t> &packet, uint32_t &to)
{
    uint8_t out[kMaxPayload];
    size_t n = 0;
    for (uint32_t s = 0; s < limit; s += 5) {
        if (f.unit->nextReport(out, n, to)) {
            f.unit->reportSent();
            packet.assign(out, out + n);
            return s;
        }
        f.platform.uptime += 5;
        if (f.platform.rtc)
            f.platform.rtc += 5;
    }
    return limit;
}

static void testReports()
{
    auto key = V.bytes("unit.key");
    const uint32_t unit = V.num("unit.unit_id"), H = 3600, day = 86400;
    std::vector<uint8_t> p;
    uint32_t to = 0;
    Fixture f;
    f.platform.board.version = 77;
    f.platform.board.battery = 64;
    f.platform.board.error = 3;
    CHECK_EQ(untilReport(f, 2 * day, p, to), 2 * day); // not activated: silent
    CHECK(!f.unit->reportInfo().on);
    f.provision();
    f.boot();
    CHECK(f.unit->reportInfo().on && !f.unit->reportInfo().received);
    CHECK_EQ(f.unit->reportInfo().sent_ago_s, kReportsOff);
    f.platform.board.hops = 2;
    f.platform.board.snr = -9;
    f.platform.board.rssi = -101;
    f.platform.board.heard_at = f.platform.uptime;

    // The first one soon after the activation, to the nearest crisis centre, readable with this unit's key only.
    CHECK_IN(untilReport(f, day, p, to), 60, 605);
    CHECK_EQ(to, 0x43430011u);
    OpenedStatus s = openStatus(p, key);
    CHECK(s.ok);
    CHECK_EQ(s.reason, kStatusFirst);
    CHECK_EQ(s.battery, 64);
    CHECK(s.alerts.empty());
    CHECK_EQ(s.details.size(), 22);
    CHECK_EQ(rd32(s.details.data()), 77);
    CHECK_EQ(rd16(s.details.data() + 6), 1); // the start after the activation
    CHECK_EQ(s.details[10], 3);
    CHECK(s.details[13] == 2 && (int8_t)s.details[14] == -9 && s.details[15] == 101);
    CHECK(rd16(s.details.data() + 16) <= 10);
    CHECK_EQ(rd32(s.details.data() + 18), V.num("keys.cz.fields.serial"));
    auto other = key;
    other[31] ^= 1;
    CHECK(!openStatus(p, other).ok);
    std::string clear(p.begin() + kHeaderLen, p.end());
    CHECK(clear.find(std::string("\x4d\0\0\0", 4)) == std::string::npos); // the version is not readable on the air

    // Nobody confirms: the next ones come sooner, and to the other crisis-centre radios.
    CHECK_IN(untilReport(f, 2 * day, p, to), H, 3 * H / 2 + 5);
    CHECK_EQ(to, 0x43430001u);
    CHECK_EQ(openStatus(p, key).reason, kStatusRegular);
    CHECK_IN(untilReport(f, 2 * day, p, to), 4 * H, 6 * H + 5);
    CHECK_EQ(to, 0x43430002u);
    s = openStatus(p, key);
    CHECK(!f.unit->reportInfo().received);
    CHECK(f.unit->onPacket(B(receiptFor({5, receiptRef(key.data(), kStatus, unit, s.report_id), 6}))) == Result::Ok);
    CHECK(f.unit->reportInfo().received);
    CHECK_EQ(f.listener.receipts.size(), 1);
    CHECK_EQ(f.listener.receipts.back(), 0);
    CHECK_IN(f.unit->reportInfo().next_s, 18 * H - 5, 30 * H);
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, s.report_id)}))) == Result::OutOfScope); // once is enough
    CHECK_IN(untilReport(f, 2 * day, p, to), 18 * H - 5, 30 * H + 5);
    CHECK_EQ(to, 0x43430011u);

    // The same version after a restart is no news; another one is.
    f.boot();
    CHECK_IN(f.unit->reportInfo().next_s, 60, 60 + 6 * H);
    untilReport(f, day, p, to);
    CHECK_EQ(openStatus(p, key).reason, kStatusRegular);
    f.platform.board.version = 78;
    f.platform.board.restart = RestartReason::Crash;
    f.boot();
    CHECK_IN(untilReport(f, day, p, to), 60, 605);
    s = openStatus(p, key);
    CHECK_EQ(s.reason, kStatusFirst);
    CHECK_EQ(rd32(s.details.data()), 78);
    CHECK_EQ(rd16(s.details.data() + 6), 3);
    CHECK_EQ(s.details[8], 1); // one of them after a crash
    CHECK_EQ(s.details[9], (int)RestartReason::Crash);

    // What the unit has refused, until the centre has read it.
    f.unit->onPacket(B(V.bytes("negative.alert_bad_signature.sealed")));
    f.unit->onPacket(B(V.bytes("negative.alert_wrong_epoch.sealed")));
    f.unit->onPacket(B(V.bytes("negative.alert_out_of_scope.sealed"))); // an alert for another region is not a fault
    for (int i = 0; i < 2; i++) {
        untilReport(f, 2 * day, p, to);
        s = openStatus(p, key);
        CHECK_EQ(s.details[11], 2);
        CHECK_EQ(s.details[12], (int)Result::UnknownKey);
    }
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, s.report_id)}))) == Result::Ok);
    untilReport(f, 2 * day, p, to);
    CHECK_EQ(openStatus(p, key).details[11], 0);

    // A new bundle, by cable, sets another interval: twice a day.
    CHECK(f.unit->installBundle(B(V.bytes("bundle_reports.sealed"))) == Result::Ok);
    untilReport(f, 2 * day, p, to);
    s = openStatus(p, key);
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, s.report_id)}))) == Result::Ok);
    CHECK_IN(f.unit->reportInfo().next_s, 9 * H, 15 * H);
    f.boot();
    untilReport(f, 2 * day, p, to);
    s = openStatus(p, key);
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, s.report_id)}))) == Result::Ok);
    CHECK_IN(f.unit->reportInfo().next_s, 9 * H, 15 * H);
}

static void testAlertReports()
{
    auto key = V.bytes("unit.key");
    const uint32_t unit = V.num("unit.unit_id"), day = 86400;
    std::vector<uint8_t> p;
    uint32_t to = 0;
    const uint32_t id = V.num("alerts.pl_only.header.msg_id");
    Fixture f;
    f.provision();
    CHECK(f.feed("alerts.pl_only") == Result::Ok);
    AlertInfo info;
    CHECK(f.unit->alertInfo(0, info) && !info.confirmed() && !info.confirmationKnown());
    // Somebody presses the button. That itself sends nothing and moves nothing: who listens to the radio must not see it.
    const uint32_t next = f.unit->reportInfo().next_s;
    CHECK(f.unit->confirmAlert(id, false));
    CHECK_EQ(f.unit->reportInfo().next_s, next);
    uint8_t out[kMaxPayload];
    size_t n = 0;
    CHECK(!f.unit->nextReport(out, n, to));
    CHECK(!f.unit->confirmAlert(id + 1, false)); // no such alert
    CHECK(f.unit->alertInfo(0, info) && info.confirmed() && !info.confirmationKnown());

    // Two reports in the first hour, both with the confirmation. The other reports that are due have their own time.
    auto alertReport = [&](Fixture &x) {
        uint32_t waited = 0;
        OpenedStatus s;
        do {
            waited += untilReport(x, 2 * day, p, to);
            s = openStatus(p, key);
            CHECK(s.ok);
        } while (s.reason != kStatusAlert && waited < 2 * day);
        CHECK_MSG(waited <= 3600 + 1800 / 16 + 5, std::to_string(waited));
        CHECK(s.details.empty());
        return s;
    };
    OpenedStatus a = alertReport(f);
    CHECK_EQ(a.alerts.size(), 1);
    CHECK_EQ(a.alerts[0].first, id);
    CHECK_EQ(a.alerts[0].second, kAlertReceived | kAlertConfirmed);
    CHECK(f.unit->alertInfo(0, info) && !info.confirmationKnown());
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, a.report_id)}))) == Result::Ok);
    CHECK(f.unit->alertInfo(0, info) && info.confirmationKnown());
    f.boot(); // both are remembered
    CHECK(f.unit->alertInfo(0, info) && info.confirmed() && info.confirmationKnown());
    CHECK_EQ(alertReport(f).alerts[0].second, kAlertReceived | kAlertConfirmed); // after a restart it reports again

    // Without a confirmation the reports look the same from outside.
    Fixture g;
    g.provision();
    CHECK(g.feed("alerts.pl_only") == Result::Ok);
    const size_t confirmedSize = p.size();
    OpenedStatus b = alertReport(g);
    CHECK_EQ(b.alerts[0].second, kAlertReceived);
    CHECK_EQ(p.size(), confirmedSize);
    CHECK(g.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, b.report_id)}))) == Result::Ok);
    CHECK(g.unit->alertInfo(0, info) && !info.confirmationKnown());
    // Confirmed in the app, after the centre has heard that the alert has arrived.
    CHECK(g.unit->confirmAlert(id, true));
    b = alertReport(g);
    CHECK_EQ(b.alerts[0].second, kAlertReceived | kAlertConfirmedInApp);
    CHECK(g.unit->alertInfo(0, info) && info.confirmed() && !info.confirmationKnown());

    // The alert says itself how long the units may take, or that they should not report. It takes turns with others.
    Fixture w;
    w.provision();
    const uint32_t now = V.num("now");
    CHECK(w.unit->onPacket(B(signedAlert("cieszyn", 0x501, now, now + day, "a", kWarning, 60))) == Result::Ok);
    CHECK_IN(w.unit->reportInfo().next_s, 15, 60);
    CHECK(w.unit->onPacket(B(signedAlert("cieszyn", 0x502, now + 1, now + day, "b", kWarning, kReportsOff))) == Result::Ok);
    CHECK_IN(w.unit->reportInfo().next_s, 15, 60);
    CHECK(w.unit->confirmAlert(0x501, false));
    a = alertReport(w);
    CHECK_EQ(a.alerts.size(), 2);
    CHECK(a.alerts[0] == std::make_pair(0x502u, (uint8_t)kAlertReceived)); // the newest first
    CHECK(a.alerts[1] == std::make_pair(0x501u, (uint8_t)(kAlertReceived | kAlertConfirmed)));
    Fixture x;
    x.provision();
    CHECK(x.unit->onPacket(B(signedAlert("cieszyn", 0x503, now, now + day, "c", kWarning, kReportsOff))) == Result::Ok);
    CHECK_IN(x.unit->reportInfo().next_s, 60, 600); // only the one after the activation

    // An alert that ends: the first two reports still go out, with the newest alert, and no more.
    Fixture e;
    e.provision();
    CHECK(e.unit->onPacket(B(signedAlert("cieszyn", 0x504, now, now + 120, "d", kWarning, 300))) == Result::Ok);
    int reports = 0;
    for (uint32_t t = 0; t < 12 * 3600;) {
        t += untilReport(e, 12 * 3600, p, to);
        a = openStatus(p, key);
        if (t < 12 * 3600 && a.reason == kStatusAlert) {
            reports++;
            CHECK(a.alerts.size() == 1 && a.alerts[0].first == 0x504);
        }
    }
    CHECK_EQ(reports, 2);
    CHECK(!e.unit->confirmAlert(0x504, false)); // too late

    // The regular report has all alerts the unit holds, also the ones that have ended.
    CHECK(e.unit->onPacket(B(signedAlert("cieszyn", 0x505, e.platform.rtc, e.platform.rtc + day, "e"))) == Result::Ok);
    do
        untilReport(e, 2 * day, p, to);
    while (openStatus(p, key).reason == kStatusAlert);
    CHECK_EQ(openStatus(p, key).alerts.size(), 2);
}

static void testReceipts()
{
    auto key = V.bytes("unit.key");
    const uint32_t unit = V.num("unit.unit_id");
    Fixture f;
    f.provision();
    uint32_t qid = 0, wait = 0, to = 0, id = 0;
    uint8_t out[kMaxPayload];
    size_t n = 0;
    std::string text = V.str("question.fields.text");
    CHECK(f.unit->ask(Str{text.data(), text.size()}, 3, 87, qid, wait) == Result::Ok);
    CHECK(f.unit->nextOutgoing(out, n, to, id));
    f.unit->markSent(id);
    // Not everything that looks like a receipt is one for this unit.
    CHECK(f.unit->onPacket(B(receiptFor({1, 2, 3}))) == Result::OutOfScope);
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key.data(), kStatus, unit, qid)}))) == Result::OutOfScope); // a report with the same number
    CHECK(f.unit->onPacket(B(V.bytes("negative.receipt_cut_short.packet"))) == Result::Malformed);
    CHECK(f.unit->onPacket(B(receiptFor({}))) == Result::Malformed);
    for (size_t i : {6, 7, 8}) { // part 1, two parts, a key
        auto bad = receiptFor({receiptRef(key.data(), kQuestion, unit, qid)});
        bad[i]++;
        CHECK(f.unit->onPacket(B(bad)) == Result::Malformed);
    }
    CHECK(f.unit->questionAt(0).state == QuestionState::Sent);
    // The published receipt is the one for this unit's first question.
    CHECK(f.unit->onPacket(B(V.bytes("receipt.packet"))) == Result::Ok);
    CHECK(f.unit->questionAt(0).state == QuestionState::Arrived);
    CHECK_EQ(f.listener.receipts.size(), 1);
    CHECK_EQ(f.listener.receipts[0], qid);
    f.platform.uptime += 86400;
    CHECK(!f.unit->nextOutgoing(out, n, to, id)); // no more repeats
    f.boot();
    CHECK(f.unit->questionAt(0).state == QuestionState::Arrived);
    CHECK(!f.unit->nextOutgoing(out, n, to, id));
    CHECK(f.feed("faq") == Result::Ok);
    CHECK(f.unit->questionAt(0).state == QuestionState::Answered);
    CHECK(f.unit->onPacket(B(V.bytes("receipt.packet"))) == Result::OutOfScope); // late: it stays answered

    // Receipts, real or made up, do not make the unit forget which messages it has had.
    CHECK(f.unit->onPacket(B(V.bytes("alerts.expired.packets.0"))) == Result::Expired);
    for (uint32_t i = 0; i < 200; i++) {
        auto r = receiptFor({i, i + 1});
        wr32(r.data() + 2, 0x1000 + i);
        f.unit->onPacket(B(r));
    }
    CHECK(f.unit->onPacket(B(V.bytes("alerts.expired.packets.0"))) == Result::Duplicate);

    // The number of a report is the nonce of its encryption: never the same one twice, whatever happens to the unit.
    Fixture g;
    g.provision();
    std::map<uint32_t, int> ids;
    std::vector<uint8_t> p;
    int sent = 0;
    for (int start = 0; start < 40; start++) {
        if (start == 10)
            g.storage.files.erase("report"); // lost, or never written by an earlier firmware
        if (start == 20)
            g.storage.files["report"].resize(7);
        if (start == 30)
            wr32(g.storage.files["report"].data() + 1, 0);
        g.boot();
        for (int i = 0; i < 1 + start % 20; i++, sent++) {
            untilReport(g, 3 * 86400, p, to);
            ids[openStatus(p, key).report_id]++;
        }
        const uint32_t last = ids.rbegin()->first;
        CHECK_EQ(last >= 0x01000000u, start >= 10);
    }
    CHECK_EQ(ids.size(), sent);
    // Flash that cannot be written: no number, no report. And with the first good write it goes on.
    g.storage.fail_writes = true;
    int silent = 0;
    for (int i = 0; i < 40; i++)
        silent += untilReport(g, 2 * 86400, p, to) == 2 * 86400;
    CHECK(silent >= 20);
    g.storage.fail_writes = false;
    CHECK(untilReport(g, 2 * 86400, p, to) <= 3605);
    CHECK_EQ(ids.count(openStatus(p, key).report_id), 0);
}

static void testReportNote()
{
    auto note = [](const char *lang, uint32_t ago, bool received, uint32_t next) {
        char b[160];
        CHECK_EQ(reportNote(lang, ago, received, next, b, sizeof(b)), strlen(b));
        return std::string(b);
    };
    CHECK_MSG(note("cs", 5 * 3600, true, 19 * 3600) == "Poslední hlášení štábu před 5 h, přijato. Další za 19 h.", note("cs", 5 * 3600, true, 19 * 3600));
    CHECK_MSG(note("pl", 119 * 60, false, 60) == "Ostatni raport dla sztabu 119 min temu, jeszcze niepotwierdzony. Następny za 1 min.", note("pl", 119 * 60, false, 60));
    CHECK_MSG(note("en", 0xffffffff, false, 300) == "No report to the centre since the unit was switched on. Next one in 5 min.", note("en", 0xffffffff, false, 300));
    CHECK_MSG(note("en", 7200, true, 0xffffffff) == "Last report to the centre 2 h ago, received.", note("en", 7200, true, 0xffffffff));
    CHECK_MSG(note("en", 0, true, 100) == "Last report to the centre 1 min ago, received. Next one in 2 min.", note("en", 0, true, 100));
    char small[10];
    CHECK_EQ(reportNote("cs", 5 * 3600, true, 19 * 3600, small, sizeof(small)), 9);
    for (size_t i = 0; i < (size_t)Ui::Count; i++)
        for (const char *lang : {"cs", "pl", "en"})
            CHECK(uiText((Ui)i, lang) && uiText((Ui)i, lang)[0]);
}

static void testManifest()
{
    auto manifest = readFile(repoRoot + "/site/releases/ci-41465c9/heltec-wireless-paper/manifest.json");
    auto sig = readFile(repoRoot + "/site/releases/ci-41465c9/heltec-wireless-paper/manifest.sig");
    auto pub = readFile(repoRoot + "/site/pubkey.json");
    auto image = readFile(repoRoot + "/site/releases/ci-41465c9/heltec-wireless-paper/firmware.bin");
    Bytes edHex, pqHex;
    CHECK(jsonGet(B(pub), "Ed25519", edHex) && jsonGet(B(pub), "ML-DSA-65", pqHex));
    std::vector<uint8_t> ed(32), pq(kMldsaPubLen);
    CHECK(hexDecode((const char *)edHex.data, edHex.size, ed.data(), 32));
    CHECK(hexDecode((const char *)pqHex.data, pqHex.size, pq.data(), kMldsaPubLen));
    PublisherKeys keys{ed.data(), pq.data()};

    // The unit accepts the very release the website's verifier accepts.
    ReleaseInfo rel;
    CHECK(verifyManifest(B(manifest), B(sig), keys, rel) == Result::Ok);
    CHECK(strcmp(rel.board, "heltec-wireless-paper") == 0);
    CHECK(strcmp(rel.file, "firmware.bin") == 0);
    CHECK_EQ(rel.size, image.size());
    uint8_t d[kHashLen];
    sha512(B(image), d);
    CHECK(memcmp(d, rel.sha512, kHashLen) == 0);
    CHECK(rel.version.prerelease && rel.version.patch == 5);
    // Releases up to 0.0.4-dev carry both signatures, but only a SHA-256.
    auto old = readFile(repoRoot + "/site/releases/ci-bdfc733/heltec-wireless-paper/manifest.json");
    auto oldSig = readFile(repoRoot + "/site/releases/ci-bdfc733/heltec-wireless-paper/manifest.sig");
    CHECK(verifyManifest(B(old), B(oldSig), keys, rel) == Result::Malformed);
    CHECK(verifyManifest(B(manifest), B(sig), keys, rel) == Result::Ok);

    auto m2 = manifest;
    m2[30] ^= 1;
    CHECK(verifyManifest(B(m2), B(sig), keys, rel) == Result::BadSignature);
    // Each signature alone is not enough.
    auto pq2 = pq;
    pq2[5] ^= 1;
    PublisherKeys k2{ed.data(), pq2.data()};
    CHECK(verifyManifest(B(manifest), B(sig), k2, rel) == Result::BadSignature);
    auto ed2 = ed;
    ed2[5] ^= 1;
    PublisherKeys k3{ed2.data(), pq.data()};
    CHECK(verifyManifest(B(manifest), B(sig), k3, rel) == Result::BadSignature);
    std::string junk = "{\"Ed25519\": 5}";
    CHECK(verifyManifest(B(manifest), Bytes((const uint8_t *)junk.data(), junk.size()), keys, rel) == Result::Malformed);

    CHECK(verifyManifest(B(manifest), B(sig), keys, rel) == Result::Ok);
    Version floor;
    CHECK(checkInstallable(rel, "heltec-wireless-paper", floor, true) == Result::Ok);
    CHECK(checkInstallable(rel, "heltec-wireless-paper", floor, false) == Result::NotAuthorized); // pre-release on a production unit
    CHECK(checkInstallable(rel, "diy-s3-eink", floor, true) == Result::Unsupported);
    Version v;
    CHECK(parseVersion("1.4.2", 5, v) && v.major == 1 && v.minor == 4 && v.patch == 2 && !v.prerelease);
    CHECK(checkInstallable(rel, "heltec-wireless-paper", v, true) == Result::Rollback);
    ReleaseInfo same = rel;
    same.version = v;
    CHECK(checkInstallable(same, "heltec-wireless-paper", v, false) == Result::Rollback); // reinstalling the same version is refused too
    Version next;
    parseVersion("1.4.3", 5, next);
    same.version = next;
    CHECK(checkInstallable(same, "heltec-wireless-paper", v, false) == Result::Ok);
    CHECK(!parseVersion("1.4", 3, v) && !parseVersion("1.4.x", 5, v) && !parseVersion("1.4.2-", 6, v) && !parseVersion("99999.1.1", 9, v));
    Version a, b;
    parseVersion("1.0.0-rc1", 9, a);
    parseVersion("1.0.0", 5, b);
    CHECK(compareVersion(a, b) < 0 && packVersion(a) < packVersion(b));
    CHECK(compareVersion(unpackVersion(packVersion(next)), next) == 0);
}

// ML-DSA verification must not need a large stack: the unit runs it on a small task stack.
static void *stackProbe(void *arg)
{
    Fixture *f = (Fixture *)arg;
    auto bundle = V.bytes("bundle.sealed");
    f->platform.rtc = V.num("now");
    *(Result *)&f->listener.probe = f->unit->installBundle(B(bundle));
    return nullptr;
}

static void testStackUse()
{
    Fixture f;
    const size_t size = 256 * 1024;
    uint8_t *stack = (uint8_t *)aligned_alloc(4096, size);
    memset(stack, 0xa5, size);
    pthread_attr_t attr;
    pthread_attr_init(&attr);
    pthread_attr_setstack(&attr, stack, size);
    pthread_t th;
    CHECK(pthread_create(&th, &attr, stackProbe, &f) == 0);
    pthread_join(th, nullptr);
    CHECK(f.listener.probe == Result::Ok);
    size_t untouched = 0;
    while (untouched < size && stack[untouched] == 0xa5)
        untouched++;
    size_t used = size - untouched;
    printf("    stack used by bundle + 3 ML-DSA-65 verifications (host, x86-64): %zu bytes\n", used);
    CHECK(used < 16 * 1024);
    free(stack);
}

// ------------------------------------------------------------------ the local link (provisioning over USB)
extern "C" int hl_mlkem_enc_derand(uint8_t *ct, uint8_t *ss, const uint8_t *pk, const uint8_t *coins);

namespace
{
struct TestHost : LocalHost {
    Unit *unit = nullptr;
    int restarts = 0, configs = 0, langs = 0;
    uint32_t nodeNumber() override { return 0x51a70001; }
    const char *version() override { return "1.4.2"; }
    const char *board() override { return "test-board"; }
    bool devKeys() override { return true; }
    Version firmwareFloor() override
    {
        Version v;
        parseVersion("1.4.0", 5, v);
        return v;
    }
    void configChanged() override { configs++; }
    void restartSoon() override { restarts++; }
    void languageChanged() override { langs++; }
    int confirms = 0;
    void alertConfirmed() override { confirms++; }
    Result ask(const char *text, uint8_t category, uint32_t &wait) override
    {
        uint32_t qid;
        return unit->ask(Str{text, strlen(text)}, category, kBatteryUnknown, qid, wait);
    }
    Result updateBegin(Bytes, Bytes) override { return Result::Unsupported; }
    Result updateWrite(Bytes) override { return Result::Unsupported; }
    Result updateFinish() override { return Result::Unsupported; }
};

struct LocalReplyT {
    Result status;
    uint16_t total;
    std::vector<uint8_t> data;
};

LocalReplyT localCall(LocalLink &link, uint8_t op, uint16_t seq = 0, uint16_t total = 0, const std::vector<uint8_t> &data = {})
{
    std::vector<uint8_t> req(kLocalHeader + data.size());
    req[0] = kLocalMagic;
    req[1] = op;
    wr16(req.data() + 2, seq);
    wr16(req.data() + 4, total);
    if (!data.empty())
        memcpy(req.data() + kLocalHeader, data.data(), data.size());
    uint8_t reply[kMaxDataPayload];
    size_t n = link.handle(B(req), reply);
    LocalReplyT r{Result::Internal, 0, {}};
    CHECK(n >= kLocalReplyHeader && reply[0] == kLocalMagic && reply[1] == (op | 0x80) && rd16(reply + 3) == seq);
    if (n >= kLocalReplyHeader) {
        r.status = (Result)reply[2];
        r.total = rd16(reply + 5);
        r.data.assign(reply + kLocalReplyHeader, reply + n);
    }
    return r;
}

Result localUpload(LocalLink &link, const std::vector<uint8_t> &blob)
{
    uint16_t total = (uint16_t)((blob.size() + kLocalData - 1) / kLocalData);
    for (uint16_t i = 0; i < total; i++) {
        size_t off = (size_t)i * kLocalData, n = blob.size() - off < kLocalData ? blob.size() - off : kLocalData;
        Result r = localCall(link, kOpWrite, i, total, std::vector<uint8_t>(blob.begin() + off, blob.begin() + off + n)).status;
        if (r != Result::Ok)
            return r;
    }
    return Result::Ok;
}
} // namespace

static void testLocalLink()
{
    Fixture f;
    f.platform.rtc = V.num("now");
    TestHost host;
    host.unit = f.unit;
    LocalLink link(*f.unit, host);
    uint8_t reply[kMaxDataPayload];

    // Only requests are answered: radio packets, replies and stubs are not local-link requests.
    auto alert = V.bytes("alerts.pl_only.packets.0");
    CHECK_EQ(link.handle(B(alert), reply), 0);
    const uint8_t replyFrame[] = {kLocalMagic, kOpHello | 0x80, 0, 0, 0, 0, 0};
    CHECK_EQ(link.handle(Bytes(replyFrame, sizeof(replyFrame)), reply), 0);
    CHECK_EQ(link.handle(Bytes(replyFrame, 3), reply), 0);

    LocalReplyT r = localCall(link, kOpHello);
    CHECK(r.status == Result::Ok);
    CHECK_EQ(r.data[0], kHelloDevKeys | kHelloReports); // nothing provisioned yet; a development build says so
    CHECK_EQ(rd32(r.data.data() + 11), 0x51a70001u);
    Version v;
    parseVersion("1.4.2", 5, v);
    CHECK_EQ(rd32(r.data.data() + 5), packVersion(v));
    CHECK(std::string((char *)r.data.data() + 19, r.data.size() - 19) == "test-board");

    // Uploads: in order, bounded, and a bundle is only installed when it verifies.
    CHECK(localCall(link, kOpWrite, 1, 3, {1, 2, 3}).status == Result::Malformed); // does not start at chunk 0
    CHECK(localCall(link, kOpWrite, 0, 200, {1}).status == Result::TooLarge);      // 200 * 227 B > 24 KiB
    CHECK(localCall(link, kOpBundle).status == Result::Malformed);                 // nothing uploaded
    auto bundle = V.bytes("bundle.sealed");
    auto bad = bundle;
    bad[300] ^= 1;
    CHECK(localUpload(link, bad) == Result::Ok);
    CHECK(localCall(link, kOpBundle).status == Result::BadSignature);
    CHECK_EQ(host.configs, 0);
    CHECK(localCall(link, kOpLock).status == Result::NotProvisioned);
    CHECK(localUpload(link, bundle) == Result::Ok);
    CHECK(localCall(link, kOpBundle).status == Result::Ok);
    CHECK_EQ(host.configs, 1);
    CHECK(localCall(link, kOpBundle).status == Result::Malformed); // the upload was consumed
    CHECK(localCall(link, kOpLock).status == Result::NotProvisioned); // a household needs its key first

    // Key agreement with fresh randomness on the unit; this test plays the station.
    r = localCall(link, kOpKemBegin);
    CHECK(r.status == Result::Ok);
    CHECK_EQ(r.total, (kMlkemPubLen + 32 + kLocalReplyData - 1) / kLocalReplyData);
    std::vector<uint8_t> pub;
    for (uint16_t i = 0; i < r.total; i++) {
        LocalReplyT c = localCall(link, kOpRead, i);
        CHECK(c.status == Result::Ok);
        pub.insert(pub.end(), c.data.begin(), c.data.end());
    }
    CHECK_EQ(pub.size(), kMlkemPubLen + 32);
    CHECK(localCall(link, kOpRead, r.total).status == Result::Malformed);
    std::vector<uint8_t> up(kMlkemCtLen + 32 + 4), stationSecret = V.bytes("kem.unit_x25519_secret");
    uint8_t ikm[64], coins[32] = {7}, stationPub[32];
    CHECK(hl_mlkem_enc_derand(up.data(), ikm, pub.data(), coins) == 0);
    x25519Public(stationSecret.data(), stationPub);
    CHECK(x25519Shared(stationSecret.data(), pub.data() + kMlkemPubLen, ikm + 32));
    memcpy(up.data() + kMlkemCtLen, stationPub, 32);
    const uint32_t unitId = 0x0badc0de;
    wr32(up.data() + kMlkemCtLen + 32, unitId);
    // The station's side of the derivation, written out independently of hl_kem.cpp.
    uint8_t salt[kHashLen], key[32], mac[kHashLen], info[24];
    Sha512 sh;
    sh.update((const uint8_t *)"HLv2 unit-key", 13);
    sh.update(pub.data(), pub.size());
    sh.update(up.data(), kMlkemCtLen + 32);
    sh.finish(salt);
    memcpy(info, "holdline unit key v2", 20);
    wr32(info + 20, unitId);
    hkdfSha512(Bytes(ikm, 64), Bytes(salt, kHashLen), Bytes(info, 24), key, 32);
    HmacSha512 hm(key, 32);
    hm.update((const uint8_t *)"HLv2-kc", 7);
    hm.update(salt, kHashLen);
    hm.finish(mac);

    CHECK(localCall(link, kOpKemFinish).status == Result::Malformed); // nothing uploaded
    auto shortUp = up;
    shortUp.pop_back();
    CHECK(localUpload(link, shortUp) == Result::Ok);
    CHECK(localCall(link, kOpKemFinish).status == Result::Malformed);
    CHECK(localUpload(link, up) == Result::Ok);
    r = localCall(link, kOpKemFinish);
    CHECK(r.status == Result::Ok);
    CHECK_EQ(r.data.size(), kKeyConfirmLen);
    CHECK(memcmp(r.data.data(), mac, kKeyConfirmLen) == 0); // unit and station hold the same key
    CHECK(localCall(link, kOpKemFinish).status == Result::Malformed); // one-shot: the ephemeral keys are gone

    CHECK(localCall(link, kOpSetLang, 0, 0, {'P', '1'}).status == Result::Malformed);
    CHECK(localCall(link, kOpSetLang, 0, 0, {'p', 'l'}).status == Result::Ok);
    CHECK_EQ(host.langs, 2);
    CHECK(localCall(link, kOpAsk, 0, 0, {1, 'x'}).status == Result::NotProvisioned); // not locked yet
    CHECK(localCall(link, kOpLock).status == Result::Ok);
    CHECK_EQ(host.restarts, 1);
    CHECK_EQ(host.configs, 2);
    r = localCall(link, kOpHello);
    CHECK_EQ(r.data[0], kHelloProvisioned | kHelloHasKey | kHelloHasBundle | kHelloDevKeys | kHelloReports);
    CHECK_EQ(rd32(r.data.data() + 1), unitId);
    CHECK(r.data[9] == 'p' && r.data[10] == 'l');

    // Locked: no new key agreement, no second lock; questions work and are rate limited.
    CHECK(localCall(link, kOpKemBegin).status == Result::NotAuthorized);
    CHECK(localCall(link, kOpLock).status == Result::Duplicate);
    CHECK(localCall(link, kOpAsk, 0, 0, {}).status == Result::Malformed);
    r = localCall(link, kOpAsk, 0, 0, {3, 'K', 'd', 'y', '?'});
    CHECK(r.status == Result::Ok);
    r = localCall(link, kOpAsk, 0, 0, {3, 'K', 'd', 'e', '?'});
    CHECK(r.status == Result::RateLimited);
    CHECK(rd32(r.data.data()) > 0 && rd32(r.data.data()) <= 600);
    // The question that went out decrypts with the key the "station" derived.
    uint8_t out[kMaxPayload], pt[kMaxPayload], nonce[12] = {0};
    size_t n = 0;
    uint32_t to = 0, qid = 0;
    CHECK(f.unit->nextOutgoing(out, n, to, qid));
    wr32(nonce, unitId);
    wr32(nonce + 4, qid);
    nonce[11] = 1;
    size_t ct = n - kHeaderLen - kGcmTagLen;
    CHECK(aes256GcmOpen(key, nonce, Bytes(out, kHeaderLen), Bytes(out + kHeaderLen, ct), out + n - kGcmTagLen, pt));
    CHECK(std::string((char *)pt, ct) == std::string("pl\x03\xff", 4) + "Kdy?");

    // ALERT hands the phone what the screen shows, in the unit's language, and READ delivers it.
    r = localCall(link, kOpAlert);
    CHECK(r.status == Result::Ok);
    CHECK_EQ(r.total, 0);
    CHECK(localCall(link, kOpRead).status == Result::Malformed); // nothing to read
    auto readAlert = [&](std::vector<uint8_t> which = {}) {
        std::vector<uint8_t> all;
        LocalReplyT a = localCall(link, kOpAlert, 0, 0, which);
        CHECK(a.status == Result::Ok);
        for (uint16_t i = 0; i < a.total; i++) {
            LocalReplyT c = localCall(link, kOpRead, i);
            CHECK(c.status == Result::Ok);
            all.insert(all.end(), c.data.begin(), c.data.end());
        }
        return all;
    };
    CHECK(f.feed("alerts.all_langs") == Result::Ok);
    auto shown = readAlert();
    CHECK(std::string(shown.begin() + kLocalAlertHeader, shown.end()) == f.shownText());
    CHECK(shown.size() > kLocalAlertHeader);
    CHECK_EQ(rd32(shown.data()), V.num("alerts.all_langs.header.msg_id"));
    CHECK_EQ(shown[4], kDanger);
    CHECK_EQ(rd32(shown.data() + 6), V.num("alerts.all_langs.fields.issued_at"));
    CHECK_EQ(rd32(shown.data() + 10), V.num("alerts.all_langs.fields.expires_at"));
    CHECK(shown[14] == 'p' && shown[15] == 'l');
    CHECK_EQ(shown[5] & kLocalAlertOriginal, 0);
    CHECK(localCall(link, kOpSetLang, 0, 0, {'c', 's'}).status == Result::Ok);
    auto shownCs = readAlert();
    CHECK(shownCs[14] == 'c' && shownCs[15] == 's');
    CHECK(shownCs != shown);
    // With two valid alerts the client can ask for each of them; without a number it gets the newest, as before.
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    CHECK_EQ(rd32(readAlert().data()), V.num("alerts.tesin.header.msg_id"));
    CHECK(readAlert({0}) == readAlert());
    CHECK(readAlert({1}) == shownCs);
    CHECK(readAlert({2}).empty());

    // CONFIRM: somebody has read it, in the app. The flags of ALERT say so, and whether the crisis centre knows.
    CHECK_EQ(shownCs[5], 0);
    std::vector<uint8_t> alertId(shownCs.begin(), shownCs.begin() + 4);
    CHECK(localCall(link, kOpConfirm, 0, 0, alertId).status == Result::Ok);
    CHECK_EQ(host.confirms, 1);
    CHECK_EQ(readAlert({1})[5], kLocalAlertConfirmed);
    CHECK_EQ(readAlert({0})[5], 0); // the other alert is not
    CHECK(localCall(link, kOpConfirm, 0, 0, {1, 2, 3, 4}).status == Result::Expired);
    CHECK(localCall(link, kOpConfirm).status == Result::Malformed);
    // REPORT and QUESTIONS, before and after the crisis centre has confirmed.
    r = localCall(link, kOpReport);
    CHECK(r.status == Result::Ok && r.data.size() == 9);
    CHECK_EQ(r.data[0], kLocalReportOn);
    CHECK_EQ(rd32(r.data.data() + 1), 0xffffffffu);
    CHECK(rd32(r.data.data() + 5) <= 1800);
    std::vector<uint8_t> p, unitKey(key, key + 32);
    uint32_t sentTo = 0;
    OpenedStatus st;
    do {
        untilReport(f, 86400, p, sentTo);
        st = openStatus(p, unitKey);
        CHECK(st.ok);
    } while (st.reason != kStatusAlert);
    f.platform.uptime += 300;
    f.unit->markSent(qid);
    r = localCall(link, kOpQuestions);
    CHECK(r.status == Result::Ok && r.data.size() == 5);
    CHECK(rd32(r.data.data()) == qid && r.data[4] == (int)QuestionState::Sent);
    CHECK(f.unit->onPacket(B(receiptFor({receiptRef(key, kStatus, unitId, st.report_id), receiptRef(key, kQuestion, unitId, qid)}))) == Result::Ok);
    r = localCall(link, kOpReport);
    CHECK_EQ(r.data[0], kLocalReportOn | kLocalReportReceived);
    CHECK_EQ(rd32(r.data.data() + 1), 300);
    CHECK_EQ(readAlert({1})[5], kLocalAlertConfirmed | kLocalAlertKnown);
    f.platform.rtc += 700;
    CHECK(localCall(link, kOpAsk, 0, 0, {2, '?'}).status == Result::Ok);
    r = localCall(link, kOpQuestions);
    CHECK_EQ(r.data.size(), 10); // the newest first
    CHECK(rd32(r.data.data()) == qid + 1 && r.data[4] == (int)QuestionState::Waiting);
    CHECK(rd32(r.data.data() + 5) == qid && r.data[9] == (int)QuestionState::Arrived);

    // A key bulletin shipped with an update goes in through SEALED; an old one is refused.
    auto next = V.bytes("keys.pl_next.sealed"), old = V.bytes("keys.pl_old.sealed");
    CHECK(localUpload(link, next) == Result::Ok);
    CHECK(localCall(link, kOpSealed).status == Result::Ok);
    CHECK(localUpload(link, old) == Result::Ok);
    CHECK(localCall(link, kOpSealed).status == Result::Rollback);
    // Updates are the host's business; unknown operations are refused, never ignored silently.
    CHECK(localCall(link, kOpUpdateData, 0, 0, {1, 2, 3}).status == Result::Unsupported);
    CHECK(localCall(link, 0x7f).status == Result::Unsupported);
    CHECK_EQ(host.restarts, 1);
}

// Whoever changes bits in many parts of one broadcast makes too many combinations to try. The next clean
// broadcast brings only parts the unit already holds: they have to count as the newest ones and be tried.
static void testCleanRepeatAfterAttack()
{
    const std::string k = "keys.pl_next";
    const size_t parts = V.num(k + ".packets.#");
    Fixture f;
    f.provision();
    for (size_t i = 0; i < parts; i++) {
        auto p = V.bytes(k + ".packets." + std::to_string(i)), fake = p;
        fake[kHeaderLen + 5] ^= 1;
        const bool before = i < 3, after = i >= 8 && i < 14;
        if (before)
            f.unit->onPacket(B(fake));
        CHECK(f.unit->onPacket(B(p)) == (i + 1 < parts ? Result::Incomplete : Result::BadSignature));
        if (after)
            f.unit->onPacket(B(fake));
    }
    f.platform.uptime += 3600;
    f.unit->tick();
    for (size_t i = 0; i < parts && f.unit->trust().serial(2) != 6; i++)
        f.unit->onPacket(B(V.bytes(k + ".packets." + std::to_string(i))));
    CHECK_EQ(f.unit->trust().serial(2), 6);

    // The same for an alert of four parts, which keeps four alternatives of each: 256 combinations.
    Reassembler *r = new Reassembler();
    Header h;
    h.type = kAlert;
    h.msg_id = 7;
    h.parts = 4;
    uint8_t chunk[kMaxChunk], out[4 * kMaxChunk];
    auto feed = [&](uint8_t part, uint8_t variant) { // variant 0 is the authentic one
        memset(chunk, part * 16 + variant, sizeof(chunk));
        h.part = part;
        int slot;
        if (r->add(h, Bytes(chunk, sizeof(chunk)), 100, slot) != Reassembler::Add::Complete)
            return false;
        bool good = false;
        for (size_t i = 0, n = 0; i < r->tries(slot) && !good; i++) {
            good = r->assemble(slot, i, out, sizeof(out), n);
            for (size_t j = 0; j < 4 && good; j++)
                good = out[j * kMaxChunk] == j * 16;
        }
        if (!good)
            r->failed(slot);
        return good;
    };
    for (uint8_t part = 0; part < 4; part++)
        for (uint8_t variant : {1, 0, 2, 3})
            CHECK(!feed(part, variant));
    bool shown = false;
    for (uint8_t part = 0; part < 4; part++)
        shown = feed(part, 0) || shown;
    CHECK(shown);
    delete r;
}

// A new bundle, by cable, revokes a stolen key as a bulletin does: at once, without a restart.
static void testBundleRevokesKey()
{
    Fixture f;
    f.provision(false);
    const uint32_t valid_to = V.num("keys.pl.fields.keys.0.valid_to");
    auto evil = signedAlert("cieszyn", 0x666, valid_to - 10, valid_to + 86400, "x");
    CHECK(f.unit->onPacket(B(evil)) == Result::Ok);
    CHECK(f.feed("alerts.tesin") == Result::Expired);
    auto next = V.bytes("bundle_next.sealed");
    CHECK(f.unit->installBundle(B(next)) == Result::Ok);
    CHECK_EQ(f.unit->trust().serial(2), 6);
    CHECK(f.unit->now() < V.num("now") + 3600);
    CHECK_EQ(f.unit->alertCount(), 0);
    CHECK_EQ(f.listener.cancelled.size(), 1);
    CHECK(f.feed("alerts.tesin") == Result::Ok);
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));
    f.unit->tick();
    f.boot();
    CHECK(f.unit->now() < V.num("now") + 3600);
    CHECK(f.shownText() == V.str("alerts.tesin.fields.texts.0.text"));
}

int main(int argc, char **argv)
{
    if (argc < 3) {
        fprintf(stderr, "usage: %s <vectors.txt> <repo-root>\n", argv[0]);
        return 2;
    }
    V.load(argv[1]);
    repoRoot = argv[2];
    RUN(testHash);
    RUN(testHeaderAndDecode);
    RUN(testTrust);
    RUN(testQuestionAndKem);
    RUN(testProvisioning);
    RUN(testAlerts);
    RUN(testNegativeVectors);
    RUN(testForgedParts);
    RUN(testFaqAndQuestions);
    RUN(testRevocationAndTime);
    RUN(testClockAndStolenKeys);
    RUN(testValidAlerts);
    RUN(testClockAcrossRestart);
    RUN(testDamagedQuestion);
    RUN(testBulletinUnderAttack);
    RUN(testCleanRepeatAfterAttack);
    RUN(testBundleRevokesKey);
    RUN(testVerifiedRelay);
    RUN(testStorageTampering);
    RUN(testIssuedNote);
    RUN(testRelayPolicy);
    RUN(testStatusCodec);
    RUN(testReportSchedule);
    RUN(testReports);
    RUN(testAlertReports);
    RUN(testReceipts);
    RUN(testReportNote);
    RUN(testManifest);
    RUN(testStackUse);
    RUN(testLocalLink);
    return finish();
}
