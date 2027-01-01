<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg">
  <img src=".github/assets/logo-light.svg" alt="Holdline logo" width="140">
</picture>

# Holdline

**Blackout alerts at home without internet or mobile signal**

[![Website](https://img.shields.io/badge/website-holdline.cz-0d7a5c)](https://holdline.cz/) [![Software license](https://img.shields.io/badge/software-GPL--3.0-0d7a5c)](LICENSE) [![Hardware license](https://img.shields.io/badge/hardware-CERN--OHL--S--2.0-0d7a5c)](LICENSE-HARDWARE) [![Last commit](https://img.shields.io/github/last-commit/MatejPetrik007/Holdline?color=0d7a5c)](https://github.com/MatejPetrik007/Holdline/commits/main)

[English](https://holdline.cz/en/) | [Čeština](https://holdline.cz/cs/) | [Polski](https://holdline.cz/pl/)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/home-dark.png">
  <img src=".github/assets/home-light.png" alt="Holdline website: home page with the E-Ink node" width="1000">
</picture>

</div>

Holdline is a proposed radio network for municipalities. Each home would have a small solar-powered node with an E-Ink screen, and the nodes would pass alerts from crisis management to each other over LoRa. The node is open hardware built around an ESP32-S3 and runs [Meshtastic](https://meshtastic.org) firmware.

**Status: prototype.** The firmware builds in CI but [has not run on hardware yet](firmware/README.md). No nodes are being delivered and no municipality has joined. We propose that the state would supply every household with an assembled node, but no authority has approved that.

What you can find here:

- A [blackout simulation](https://holdline.cz/en/blackout) of Cieszyn and Český Těšín, where an alert fails over the cell network and then reaches homes through the mesh.
- [Instructions for building a node](https://holdline.cz/en/hardware#pins): a parts list with shop links, an interactive pin diagram, a wiring guide and a firmware variant for the DIY board ([`hardware/`](hardware/), [`firmware/household/variants/diy_s3_eink/`](firmware/household/variants/diy_s3_eink/)). It runs on a 2–6 W solar panel and one 18650 cell.
- Reference designs of add-ons for deaf, blind and deafblind people ([`hardware/addons/`](hardware/addons/)). They include a Braille keyboard and a haptic band that recognises sounds, with an optional speech-to-text hub.
- [Calculators](https://holdline.cz/en/solar#lab) for airtime, link budget and solar power. They also draw the LoRa chirps of your message for every preset.
- A phone app for Android and iPhone that updates a node's firmware over Bluetooth ([`app/`](app/README.md)).
- A read-only [question channel](https://holdline.cz/en/faq) in English, Czech and Polish. Users cannot message each other.
- Firmware releases signed with ML-DSA-65 (FIPS 204) and Ed25519. The [Firmware page](https://holdline.cz/en/firmware#verify) checks them in your browser.

> This is an unofficial community project. It is not affiliated with or endorsed by the Meshtastic project. LoRa radio is regulated, so check your local rules before transmitting.

## Publisher key fingerprints

Compare these with the fingerprints that the [Firmware page](https://holdline.cz/en/firmware#verify) shows after it checks a release:

```
ML-DSA-65
aa97696d560b91cb6d5a6225e3e42847fc525d216c8a2d44f1fe05867ca24c8b28b3454aba69edde226b7cc0b060e50b674d0c441317c9726982e1f2586a72e6
Ed25519
f604a292285b5d06d4d927a4f54b76be1c126eb232d72ed7d81c59c3f5f9dfc37fb924181d07b581431a6eed4252eedcef0134eefd1cbacaef1f1359ddde5b8d
```

They are the SHA-512 of each public key in [`site/pubkey.json`](site/pubkey.json). Until January 2027 this README showed the SHA-256 of the same keys.

## Repository layout

| Path | What |
|---|---|
| `site/` | Static website, deployed to GitHub Pages. Its settings are in `site/config.js`. After a change raise the number in every `?v=` of `index.html`, `app.js` and `render.js`; the build stops when they differ |
| `site/routes.js` | Page addresses, in the form `/<lang>/<slug>` |
| `site/content/` | Page texts in `en.js`, `cs.js` and `pl.js`, titles and descriptions in `meta.js` |
| `site/pins.js` | Pin maps and parts lists |
| `site/channel.json` | Questions and answers in the channel, written by a workflow |
| `site/theme.js` | Applies the chosen light or dark theme before anything is painted |
| `site/data/` | Municipalities for the question form. `cz.json` has 6254 Czech ones, with districts and regions as of 1 January 2021 and counts checked against the Czech Statistical Office list of 1 January 2026. `pl.json` has 2479 Polish ones from TERYT TERC as of 1 January 2026 |
| `site/releases.json`, `site/releases/` | Signed test builds from CI, see [Signed releases](#signed-releases) |
| `site/demo.js` | Blackout simulation: the cell network and Meshtastic managed flooding |
| `site/lab.js` | Calculators at the bottom of the Solar page: airtime, LoRa chirps, solar power |
| `site/extras.js` | Animated E-Ink screen and background on the home page, search (⌘K), heading links |
| `site/vendor/noble.js` | Bundled library that checks ML-DSA and Ed25519 signatures, built with `npm run vendor` |
| `tools/pages.mjs` | Runs at deploy. Writes one complete HTML file per address, `start.js` (opens `/` in the visitor's language before anything is painted), `sitemap.xml`, `robots.txt` and `llms.txt` |
| `tools/sign.mjs` | Key generation and release signing |
| `tools/sign-ci.sh` | Signs the CI builds of a firmware tag, all boards at once |
| `tools/channel.mjs` | Translates questions and answers with Claude and updates the channel |
| `tools/security/` | Security watch: looks for known bugs in everything we pin and for new ones in our code (see [Security watch](#security-watch)) |
| `hardware/` | Parts list, wiring and accessibility add-ons |
| `firmware/` | Public firmware of the household unit: [specification](firmware/SPEC.md), [protocol and test vectors](firmware/protocol/), the unit engine with tests that run on a computer, and the Meshtastic module. [Not yet run on hardware](firmware/README.md) |
| `app/` | Phone app for Android and iPhone, in a Flutter and a native version. It installs signed firmware updates over Bluetooth, shows the current alert and lets a person confirm it, sends questions, shows whether they have arrived, and changes the unit's language. [Not yet tried with a real unit](app/README.md) |

## How the question channel works

In a real deployment only the municipality's crisis centre would answer. No municipality has joined yet, so for now the project's maintainer does.

1. A visitor fills in the question form on the website. It opens a pre-filled GitHub issue (`.github/ISSUE_TEMPLATE/question.yml`).
2. `.github/workflows/question-lock.yml` locks the issue, so only maintainers can comment. Nothing is on the website yet, but the issue itself is public.
3. A maintainer reads the question and sets the label `approved`. `.github/workflows/question-channel.yml` then translates it into English, Czech and Polish and adds it to `site/channel.json`.
4. A maintainer comments on the issue. The workflow translates that comment, publishes it in the channel as the answer and closes the issue. Answering a question that has no label yet approves it as well.
5. The site redeploys automatically.

To set it up, create the label `approved`, add the repository secret `ANTHROPIC_API_KEY` (Settings → Secrets → Actions) and set a monthly spending limit for that key. Without the key, approved questions are published untranslated.

## Registrations

The Form page is a placeholder, and nobody collects registrations yet. Whoever deploys Holdline puts their own form there, with their own hosting and database. The form would ask about disabilities, which is health data (GDPR Article 9), so registrations must never go into public issues or ordinary e-mail.

## Signed releases

Signed releases are listed in [`site/releases.json`](site/releases.json) and on the [Firmware page](https://holdline.cz/en/firmware). Each directory holds `manifest.json`, `manifest.sig` and the images they sign: `firmware.bin` is the application, which a signed update carries, and `firmware.factory.bin` (from 0.0.5-dev on) is the complete image for a first flash by cable. To check a release, drop an image, the manifest and its signatures on that page, or press the button there to try it with the newest release.

| Directory | What |
|---|---|
| [`site/releases/ci-41465c9/<board>/`](site/releases/ci-41465c9/) | **Test builds**, version `0.0.5-dev`, from the [Firmware workflow](.github/workflows/firmware.yml) run on commit `41465c9` (tag `firmware-v0.0.5-dev`), one per board: `diy-s3-eink`, `heltec-vision-master-e213`, `heltec-vision-master-e290`, `heltec-wireless-paper`. `build-info.txt` is the CI's own record. They pin the publisher key above and the **development root keys**, and have not run on hardware: not for deployment. |
| [`ci-bdfc733`](site/releases/ci-bdfc733/), [`ci-7aa217f`](site/releases/ci-7aa217f/), [`ci-6a93dcc`](site/releases/ci-6a93dcc/) | Older test builds: `0.0.4-dev`, `0.0.3-dev` and `0.0.2-dev`. Only for reference: their signed manifests have no SHA-512, so the website, the phone apps and newer units no longer accept them. |

The image is identified by its SHA-512 and by nothing else. The manifest of `0.0.5-dev` still lists a SHA-256 beside it, which nothing reads any more. Later ones have only the SHA-512, so units with `0.0.5-dev` or older cannot take them as an update and need one flash by cable.

The [Releases page on GitHub](https://github.com/MatejPetrik007/Holdline/releases) is separate. Pushing a tag `v<version>` fills it with the [Flutter version](app/README.md#two-versions) of the phone app and with firmware images for a first flash by cable, see [`release.yml`](.github/workflows/release.yml). Those images come straight from CI and are not signed by the publisher. An entry `firmware-v<version>` there belongs to a signed test build. If it has factory images, they are the files from the Firmware page, and the signatures from there cover them. Until the real root keys exist, every release there is marked as a test build, whatever its version.

## Signing a release

```bash
npm install
npm run keygen                      # once: keys/private.json (gitignored, keep offline) + site/pubkey.json
node tools/sign.mjs sign path/to/firmware.bin site/releases/v1.0.0 \
  --factory path/to/firmware.factory.bin \
  --version 1.0.0 --board heltec-wireless-paper --commit <upstream sha> \
  --note "..." --note-cs "..." --note-pl "..."
```

`--factory` puts the complete image for a first flash under the same signatures. The application stays the first file of the manifest, because that is the one a unit takes as an update. `--note` goes into the signed manifest. `--note-cs`, `--note-pl` and `--note-en` go only into `site/releases.json`, so that the Firmware page can show the note in the reader's language.

Then commit `site/releases/`, `site/releases.json` and (after keygen) `site/pubkey.json`, and update the fingerprints in this README.

### Signing test builds from CI

A tag `firmware-v<version>-<suffix>` builds every board with that version. The version has to be higher than the last one: a unit refuses the version it already runs, and the suffix does not count (`0.0.2-dev` and `0.0.2-dev2` are equal). When the run is finished, on the machine with the keys:

```bash
tools/sign-ci.sh firmware-v0.0.2-dev
```

It downloads the images with the [GitHub CLI](https://cli.github.com) (`gh auth login` once). Without it, download the zips from the run in the browser, put them in `.ci/` and add `--zips`, or `--zips <dir>` for another directory. The script checks that the board, the version, the commit and the SHA-512 of both images are those in the CI's record, and signs them after you confirm, one manifest for each board. Before you do, make sure that the run has passed and compare the hashes with the summary of the run on GitHub.

### Keeping the two keys apart

A release needs both signatures. While both private keys are in one file, stealing that file is enough to sign one. `split` writes the same keys into two files, each encrypted with its own passphrase. The public keys and the fingerprints stay as they are.

```bash
node tools/sign.mjs split           # keys/private.json -> keys/ml-dsa-65.json + keys/ed25519.json
```

Move one file to another device, make backups of both, and then delete `keys/private.json` and every copy of it. From then on a release takes two steps:

```bash
# device 1
node tools/sign.mjs sign path/to/firmware.bin site/releases/v1.0.0 \
  --factory path/to/firmware.factory.bin \
  --version 1.0.0 --board heltec-wireless-paper --commit <upstream sha> --key keys/ml-dsa-65.json
# device 2, after comparing the hash with a build of its own
node tools/sign.mjs cosign site/releases/v1.0.0 --key keys/ed25519.json --note-cs "..." --note-pl "..."
```

`cosign` first checks the other signature and the hashes of the images. Only then does it sign and add the release to `site/releases.json`.

## Security watch

`.github/workflows/security-watch.yml` runs every night, looks for bugs that concern Holdline, prepares the fixes and writes to bezpecnost@holdline.cz.

**The Monday report** comes every Monday morning, also when nothing needs to change. It lists:

- fixes that are ready to push: why, what changes and how, the result of the tests, and what is left for you (a try on hardware, for example);
- problems without a finished fix;
- what changed outside: new versions of Meshtastic and the libraries, known bugs, advice of NIST, NSA, CISA and NÚKIB;
- what changed in `main`, and what to watch out for because of it.

Critical and high ones do not wait for Monday. Their e-mail comes the same morning.

**What it looks at**

- **Known bugs, every night.** `tools/security/sources.mjs` asks OSV, NVD and the GitHub advisories and release notes of the projects we use: npm, PyPI, Dart and Android packages, GitHub Actions, Meshtastic, Crypto, mldsa-native, mlkem-native, ESP-IDF, RadioLib, NimBLE and the ESP32 hardware. Claude then checks each new entry against our code. At most 30 a night, so the first nights work through the backlog. A night without new entries does not use Claude.
- **Cryptography, every night.** [`firmware/crypto.json`](firmware/crypto.json) lists which algorithms Holdline uses and for what, and under `target` what to move to. `tools/security/guidance.mjs` compares it with the [status that NIST gives each algorithm](https://csrc.nist.gov/projects/crypto-transitions/timelines) and reads the news of the authorities. A use is reported when none of its algorithms stays acceptable.
- **Our own code, once a week.** One of four parts in turn (`protocol`, `module`, `tools`, `site`), and the changes of the week. A second agent tries to disprove every finding before it is reported.

**How fixes arrive**

- If only pinned versions change, or if an authority has publicly rejected an algorithm, the fix is a pull request with a test build of the firmware and the app. Merge it to push it.
- Any other fix is a patch in the e-mail, because this repository is public and the bug would be too. The report has the commands: `git am -3 <files>`, `git push`.
- Nothing is ever pushed to `main`. Before every Monday report the patches are brought up to date with `main` and tested again, alone and all together. A pull request that no longer fits is made anew.
- Do not want one? Close the pull request, or run the workflow with the mode `drop` and the code from the report.
- Test builds are not signed, so no unit takes them over Bluetooth. A release still needs you: merge, try it on a board, tag, and `tools/sign-ci.sh` on the computer with the keys.

The agents have no shell, no network and no mail password, and cannot push. Code they changed is tested as another user, without a network and without secrets. What the jobs pass on to each other is encrypted.

**Setup** (Settings → Secrets and variables → Actions):

| Secret | Value |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Signs in with a Claude subscription, no API key. Make it with `npx @anthropic-ai/claude-code setup-token`; it is valid for one year. The watch does not run without it |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | Mail server and login that may send as `bezpecnost@holdline.cz` |
| `SMTP_PORT` | Only if it is not 465 (TLS). Any other port uses STARTTLS |
| `SMTP_FROM` | Only if the login is not the sender address |

Also allow "GitHub Actions to create and approve pull requests" (Settings → Actions → General). Without it, the branch is pushed and the e-mail links to it. Then run the workflow by hand: `mail-test` sends a test e-mail, `report` does everything at once and sends the full report.

The agents use the same usage limits as the owner's own chats, so they work at night and stop at five in the morning. When a limit is reached, the next night goes on where they stopped. Replacing an algorithm is the most expensive job and may take several nights.

GitHub pauses scheduled workflows of a public repository after 60 days without activity and sends an e-mail about it.

`node tools/security/watch.mjs scan` prints the list for the current pins, on any computer and without keys.

## Run locally

```bash
npm run serve    # http://localhost:8080
```

## Reporting a vulnerability

Please report it privately. [`SECURITY.md`](SECURITY.md) says how.

## Licences

Firmware-related code and the website are under GPL-3.0 ([`LICENSE`](LICENSE)). Hardware designs are under CERN-OHL-S-2.0 ([`LICENSE-HARDWARE`](LICENSE-HARDWARE)).
