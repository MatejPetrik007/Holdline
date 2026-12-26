#!/usr/bin/env node
// Signs the test builds that CI made for a firmware tag (a version with a suffix), one release per board. Run it on the machine with the publisher keys.
//
//   node tools/sign-ci.mjs firmware-v0.0.1-dev [--key <file> [--key <file>]]     -> site/releases/ci-<commit>/<board>/
//
// It downloads the images with the GitHub CLI (`gh`), compares them with the CI's own record and with build/out/<board>/,
// if you have built the same tag yourself, asks once, and then runs tools/sign.mjs for each board.
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

process.chdir(join(dirname(fileURLToPath(import.meta.url)), '..'));
const fail = (msg) => { console.error(msg); process.exit(1); };
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sha256 = (file) => createHash('sha256').update(readFileSync(file)).digest('hex');
const unhex = (s) => new Uint8Array(Buffer.from(s ?? '', 'hex'));

const [tag, ...keyArgs] = process.argv.slice(2);
if (!/^firmware-v\d+\.\d+\.\d+-[\w.]+$/.test(tag ?? '')) fail('usage: node tools/sign-ci.mjs firmware-v<version>-<suffix> [--key <file> [--key <file>]]');
const version = tag.slice('firmware-v'.length);
const commit = run('git', ['rev-parse', '--verify', `refs/tags/${tag}^{commit}`]);
const outRoot = `site/releases/ci-${commit.slice(0, 7)}`;
if (existsSync(outRoot)) fail(`${outRoot} exists.`);

const { workflow_runs: runs } = JSON.parse(run('gh', ['api', `repos/{owner}/{repo}/actions/workflows/firmware.yml/runs?event=push&head_sha=${commit}`]));
const ci = runs.find((r) => r.head_branch === tag);
if (!ci) fail(`No Firmware run for ${tag} on GitHub. Has the tag been pushed?`);
if (ci.conclusion !== 'success') fail(`The Firmware run is not finished or has failed: ${ci.html_url}`);

const dir = mkdtempSync(join(tmpdir(), 'holdline-'));
run('gh', ['run', 'download', String(ci.id), '--dir', dir]);
const builds = readdirSync(dir).sort().map((name) => {
  const at = join(dir, name), image = join(at, 'firmware.bin');
  const info = Object.fromEntries(readFileSync(join(at, 'build-info.txt'), 'utf8').trim().split(/\r?\n/).map((l) => l.split(/=(.*)/s)));
  const upstream = info.upstream.match(/\(([0-9a-f]{40})\)/)?.[1];
  if (name !== `holdline-${info.board}` || info.version !== version || info.holdline_commit !== commit || info.sha256 !== sha256(image) || !upstream) fail(`${name} is not the build of ${tag}.`);
  const own = `build/out/${info.board}`;
  const ownInfo = existsSync(`${own}/build-info.txt`) ? readFileSync(`${own}/build-info.txt`, 'utf8') : '';
  const comparable = ownInfo.includes(`version=${version}\n`) && ownInfo.includes(`holdline_commit=${commit}\n`);
  return { board: info.board, at, image, upstream, sha: info.sha256, own: !comparable ? 'no build of your own' : sha256(`${own}/firmware.bin`) === info.sha256 ? 'same as your own build' : 'DIFFERS from your own build' };
});
if (!builds.length) fail('The run has no images.');

console.log(`${tag}, commit ${commit}\n${ci.html_url}\n`);
for (const b of builds) console.log(`${b.board}\n  ${b.sha}  (${b.own})`);
const rl = createInterface({ input: process.stdin, output: process.stdout });
const answer = await rl.question(`\nSign these ${builds.length} images as ${version}? Type yes: `);
rl.close();
if (answer.trim() !== 'yes') fail('Nothing signed.');

// sign.mjs puts each release on top of the list, so the last one signed is the first one on the website.
const c = commit.slice(0, 7);
const pub = JSON.parse(readFileSync('site/pubkey.json', 'utf8'));
let half = false;
for (const b of builds.toReversed()) {
  const out = `${outRoot}/${b.board}`;
  const en = `TEST release: CI build of Holdline commit ${c} (development root keys, not tested on hardware). Not for deployment.`;
  execFileSync(process.execPath, ['tools/sign.mjs', 'sign', b.image, out, '--version', version, '--board', b.board, '--commit', b.upstream, '--note', en, '--note-en', en,
    '--note-cs', `TESTOVACÍ vydání: sestavení z CI pro commit Holdline ${c} (vývojové kořenové klíče, netestováno na hardwaru). Není určeno k nasazení.`,
    '--note-pl', `Wydanie TESTOWE: kompilacja z CI dla commita Holdline ${c} (deweloperskie klucze główne, nietestowane na sprzęcie). Nie do wdrożenia.`, ...keyArgs], { stdio: 'inherit' });
  copyFileSync(join(b.at, 'build-info.txt'), `${out}/build-info.txt`);
  const manifest = new Uint8Array(readFileSync(`${out}/manifest.json`)), sig = JSON.parse(readFileSync(`${out}/manifest.sig`, 'utf8'));
  for (const [alg, impl] of [['ML-DSA-65', ml_dsa65], ['Ed25519', ed25519]]) {
    if (!sig[alg]) { half = true; continue; }
    if (!impl.verify(unhex(sig[alg]), manifest, unhex(pub[alg]))) fail(`\nThe ${alg} key is not the one in site/pubkey.json. Do not publish this. Undo: git restore site/releases.json, and delete ${outRoot}`);
  }
}
console.log(half ? '\nOne signature is still missing: see `cosign` in the README.' : `\nBoth signatures of all ${builds.length} releases are valid. Commit ${outRoot} and site/releases.json.`);
