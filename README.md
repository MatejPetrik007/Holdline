<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img src=".github/assets/logo-light.svg" alt="Holdline logo" width="140">
</picture>

# Holdline

**Meshtastic E-Ink node: open hardware, off-grid, verifiable**

[![Website](https://img.shields.io/badge/website-holdline.cz-0d7a5c)](https://holdline.cz/) [![Software license](https://img.shields.io/badge/software-GPL--3.0-0d7a5c)](LICENSE) [![Hardware license](https://img.shields.io/badge/hardware-CERN--OHL--S--2.0-0d7a5c)](LICENSE-HARDWARE) [![Last commit](https://img.shields.io/github/last-commit/MatejPetrik007/Holdline?color=0d7a5c)](https://github.com/MatejPetrik007/Holdline/commits/main)

[English](https://holdline.cz/en/) | [Čeština](https://holdline.cz/cs/) | [Polski](https://holdline.cz/pl/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/home-dark.png">
  <img src=".github/assets/home-light.png" alt="Holdline website: home page with the E-Ink node" width="1000">
</picture>

</div>

An open-hardware, solar-powered [Meshtastic](https://meshtastic.org) LoRa node for ESP32-S3 boards with E-Ink displays:

- **Delivered fully assembled** to every household: plug in the solar panel and mount it. Soldering is optional.
- **Blackout demo**: an interactive simulation of an alert failing over the cell network and reaching every node through the mesh (Cieszyn / Český Těšín).
- **Or build it at home** with a parts list (with shop links), an interactive pin diagram, a pin-by-pin wiring guide and a DIY firmware variant ([`hardware/`](hardware/), [`variants/diy_s3_eink/`](variants/diy_s3_eink/)).
- **Runs off-grid on solar**: a 2–6 W panel plus one 18650 cell.
- **Accessibility add-ons** for deaf, blind and deafblind people: a Braille keyboard and the haptic band Pro (proposed for state supply) (with sound recognition and an optional speech-to-text hub), both open hardware; delivery by a technician on request ([`hardware/addons/`](hardware/addons/)).
- **Crisis centre Q&A**: people ask only the crisis centre, never each other. Approved questions are auto-translated into EN / CS / PL and published with the official answer in a read-only channel.
- **Lab** (on the Solar tab): type a message to see its bytes, time on air, link budget and LoRa chirps for every preset; size a solar setup per month and simulate two weeks of weather.
- **Verifiable firmware**: SHA-256 manifests signed with ML-DSA-65 (FIPS 204) + Ed25519, verified entirely in the browser.

> Unofficial community project. Not affiliated with or endorsed by the Meshtastic project. LoRa use is regulated; check your local rules.

## Publisher key fingerprints

Compare these with the fingerprints shown on the Verify page:

```
ML-DSA-65  5bfb726d48249bf18f6e570ea20da1b68c149f2cc723f5c5d74dce3ea443cff2
Ed25519    68ee6a866ac118bec01c312a440611961c9ecaac1f73a77dbd3add9d9dba2c4e
```

## Repository layout

| Path | What |
|---|---|
| `site/` | Static website, deployed to GitHub Pages. Addresses are `/<lang>/<slug>`, set in `site/routes.js`; `tools/pages.mjs` writes one complete HTML file per address at deploy, plus `sitemap.xml`, `robots.txt` and `llms.txt`. Titles and descriptions are in `site/content/meta.js`. Content in `site/content/{en,cs,pl}.js`, pin maps in `site/pins.js`, settings in `site/config.js` |
| `site/channel.json` | Read-only Q&A channel data (written by the workflow) |
| `site/data/` | Municipalities for the question form: `cz.json` (6254 obcí, district and region as of 1 January 2021, counts checked against the Czech Statistical Office list of 1 January 2026) and `pl.json` (2479 gminy, TERYT TERC as of 1 January 2026) |
| `site/releases.json`, `site/releases/` | Signed releases: a **demo** of random bytes and **test** builds from CI (see [Signed releases](#signed-releases)) |
| `site/demo.js` | Blackout simulation (cell network vs. Meshtastic managed flooding) |
| `site/lab.js` | Lab (bottom of the Solar tab): LoRa packet/airtime calculator, chirp visualiser, solar autonomy simulator |
| `site/extras.js` | Living E-Ink hero, ambient mesh canvas, ⌘K search palette, heading anchors, scroll reveal |
| `site/vendor/noble.js` | Bundled ML-DSA + Ed25519 verifier (`npm run vendor`) |
| `tools/sign.mjs` | Key generation and release signing |
| `tools/sign-ci.sh` | Signs the CI builds of a firmware tag, all boards at once |
| `tools/channel.mjs` | Translates questions and answers with Claude and updates the channel |
| `hardware/` | Open-hardware docs: parts list, wiring, accessibility add-ons |
| `firmware/` | Public household-unit firmware: [specification](firmware/SPEC.md), [protocol and test vectors](firmware/protocol/), unit engine with host tests, Meshtastic overlay. Builds in CI; [not yet run on hardware](firmware/README.md) |
| `app/` | Phone app for Android and iPhone: signed firmware updates over Bluetooth, the current alert, questions, the unit's language. In two versions, Flutter and native. [Not yet tried with a real unit](app/README.md) |
| `variants/diy_s3_eink/` | Firmware variant for the DIY board (copy into `meshtastic/firmware/variants/`) |

## How the Q&A channel works

1. A visitor fills in the question form on the website. It opens a pre-filled GitHub issue (`.github/ISSUE_TEMPLATE/question.yml`).
2. `.github/workflows/question-lock.yml` **locks the issue**, so only maintainers can comment and users can't talk to each other. Nothing is published yet.
3. A maintainer reads the question and sets the label **`approved`**. `.github/workflows/question-channel.yml` then translates it into EN / CS / PL and adds it to `site/channel.json`.
4. A maintainer (the crisis centre) comments on the issue. That comment is the official answer: it is translated, published to the channel, and the issue is closed. Answering a question that has no label yet approves it as well.
5. The site redeploys automatically.

**Setup:** create the label `approved` and add the repository secret `ANTHROPIC_API_KEY` (Settings → Secrets → Actions); set a monthly spending limit for that key. Without the key, approved questions are still published, just untranslated.

## Registrations

The Form tab is a placeholder. Whoever deploys Holdline puts their own form there, with their own hosting and database. It would ask about disabilities, which is health data (GDPR Article 9), so registrations must never go into public issues or ordinary e-mail.

## Signed releases

Listed in [`site/releases.json`](site/releases.json) and on the website's Firmware page. Each directory holds `firmware.bin`, `manifest.json` and `manifest.sig`; drop the three files on the Verify page, or press its demo button.

| Directory | What |
|---|---|
| [`site/releases/ci-6a93dcc/<board>/`](site/releases/ci-6a93dcc/) | **Test builds**, version `0.0.2-dev`, from the [Firmware workflow](.github/workflows/firmware.yml) run on commit `6a93dcc` (tag `firmware-v0.0.2-dev`), one per board: `diy-s3-eink`, `heltec-vision-master-e213`, `heltec-vision-master-e290`, `heltec-wireless-paper`. `build-info.txt` is the CI's own record (SHA-256 included). They pin the publisher key above and the **development root keys**, and have not run on hardware: not for deployment. `firmware.bin` is the application image a signed update carries; a first flash needs the factory image from the CI artifact. |
| [`site/releases/demo-0.0.1/`](site/releases/demo-0.0.1/) | **Demo**: 4096 random bytes, not firmware. Only for trying the verifier. |

The [Releases page on GitHub](https://github.com/MatejPetrik007/Holdline/releases) is something else: it holds the phone app (the [Flutter version](app/README.md#two-versions)) together with the firmware images for a first flash by cable, straight from CI and not signed by the publisher. A tag `v<version>` fills it, see [`release.yml`](.github/workflows/release.yml). Test builds are `v0.0.0-dev` there as well.

## Signing a release

```bash
npm install
npm run keygen                      # once: keys/private.json (gitignored, keep offline) + site/pubkey.json
node tools/sign.mjs sign path/to/firmware.bin site/releases/v1.0.0 \
  --version 1.0.0 --board heltec-wireless-paper --commit <upstream sha> \
  --note "..." --note-cs "..." --note-pl "..."
```

`--note` goes into the signed manifest; `--note-cs`, `--note-pl` and `--note-en` only into `site/releases.json`, so that the Firmware page shows the note in the reader's language.

Then commit `site/releases/`, `site/releases.json` and (after keygen) `site/pubkey.json`, and update the fingerprints in this README.

### Signing test builds from CI

A tag `firmware-v<version>-<suffix>` builds every board with that version. The version has to be higher than the last one: a unit refuses the version it already runs, and the suffix does not count (`0.0.2-dev` and `0.0.2-dev2` are equal). When the run is finished, on the machine with the keys:

```bash
tools/sign-ci.sh firmware-v0.0.2-dev
```

It downloads the images with the [GitHub CLI](https://cli.github.com) (`gh auth login` once). Without it, download the zips from the run in the browser, put them in `.ci/` and add `--zips`, or `--zips <dir>` for another directory. The script checks that the board, version, commit and SHA-256 of each image are those in the CI's record, and signs them after you confirm. Before you do, make sure that the run has passed and compare the hashes with the summary of the run on GitHub.

### Keeping the two keys apart

A release needs both signatures. While both private keys are in one file, stealing that file is enough to sign one. `split` writes the same keys into two files, each encrypted with its own passphrase. The public keys and the fingerprints stay as they are.

```bash
node tools/sign.mjs split           # keys/private.json -> keys/ml-dsa-65.json + keys/ed25519.json
```

Move one file to another device, make backups of both, and then delete `keys/private.json` and every copy of it. From then on a release takes two steps:

```bash
# device 1
node tools/sign.mjs sign path/to/firmware.bin site/releases/v1.0.0 \
  --version 1.0.0 --board heltec-wireless-paper --commit <upstream sha> --key keys/ml-dsa-65.json
# device 2, after comparing the hash with a build of its own
node tools/sign.mjs cosign site/releases/v1.0.0 --key keys/ed25519.json --note-cs "..." --note-pl "..."
```

`cosign` first checks the other signature and the hash of `firmware.bin`. Only then does it sign and add the release to `site/releases.json`.

## Run locally

```bash
npm run serve    # http://localhost:8080
```

## Reporting a vulnerability

Privately, please: see [`SECURITY.md`](SECURITY.md).

## Licences

Firmware-related code and website: GPL-3.0 (`LICENSE`). Hardware designs: CERN-OHL-S-2.0 (`LICENSE-HARDWARE`).
