#!/usr/bin/env node
// Release signing tool: ML-DSA-65 (FIPS 204) + Ed25519 hybrid.
//
//   node tools/sign.mjs keygen                       -> keys/private.json (NEVER commit) + site/pubkey.json
//   node tools/sign.mjs split                        -> keys/ml-dsa-65.json + keys/ed25519.json: the same keys, one per file,
//                                                        each behind its own passphrase
//   node tools/sign.mjs sign <firmware.bin> <outDir> --version 1.0.0 --board heltec-wireless-paper --commit <sha>
//                                                     -> <outDir>/firmware.bin, manifest.json, manifest.sig
//                                                        and an entry appended to site/releases.json
//             [--factory <firmware.factory.bin>]       -> also the complete image for a first flash, under the same signatures
//   node tools/sign.mjs cosign <outDir>              -> adds the second signature, when `sign` had only one of the two keys
//
// `--key <file>` names a key file for split, sign and cosign; it may be given twice. Without it: keys/private.json, or the
// files that `split` wrote. A release needs both signatures, so whoever steals one of two separate files cannot sign it.
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';
import { ed25519 } from '@noble/curves/ed25519.js';
import { createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hex = (u8) => Buffer.from(u8).toString('hex');
const unhex = (s) => new Uint8Array(Buffer.from(s, 'hex'));
const sha512 = (buf) => createHash('sha512').update(buf).digest('hex');
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const fail = (msg) => { console.error(msg); process.exit(1); };

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

const ALGS = {
  'ML-DSA-65': { file: 'ml-dsa-65.json', impl: ml_dsa65 },
  Ed25519: { file: 'ed25519.json', impl: ed25519 },
};
const keyPath = (name) => join(root, 'keys', name);
const pubFile = arg('pub', join(root, 'site', 'pubkey.json'));
const publicKeys = () => (existsSync(pubFile) ? readJson(pubFile) : {});
const signWith = (alg, secret, bytes) => ALGS[alg].impl.sign(bytes, unhex(secret));
const verifies = (alg, sig, bytes, pub) => {
  try { return ALGS[alg].impl.verify(unhex(sig), bytes, unhex(pub[alg])); } catch { return false; }
};

// ---- passphrases: typed without echo; when the input is not a terminal, one line each
let input;
async function passphrase(question) {
  if (!input) {
    const mute = new Writable({ write: (_chunk, _enc, done) => done() });
    const rl = createInterface({ input: process.stdin, output: mute, terminal: process.stdin.isTTY });
    rl.on('SIGINT', () => process.exit(130));
    input = { rl, lines: rl[Symbol.asyncIterator]() };
  }
  process.stderr.write(question);
  const { value, done } = await input.lines.next();
  process.stderr.write('\n');
  if (done) fail('No passphrase given.');
  return value;
}
async function newPassphrase(what) {
  for (;;) {
    const a = await passphrase(`New passphrase for ${what} (at least 12 characters): `);
    if (a.length < 12) console.error('Too short.');
    else if (a !== (await passphrase('Again: '))) console.error('They differ.');
    else return a;
  }
}

// ---- key files: { "<alg>": "<secret key, hex>" }, in the clear or behind a passphrase (scrypt, AES-256-GCM)
const SCRYPT = { N: 2 ** 17, r: 8, p: 1 };
const deriveKey = (pass, salt, { N, r, p }) => scryptSync(pass.normalize('NFKC'), salt, 32, { N, r, p, maxmem: 256 * N * r });

function protect(keys, pass) {
  const head = { holds: Object.keys(keys), kdf: 'scrypt', ...SCRYPT, salt: hex(randomBytes(16)), cipher: 'aes-256-gcm', iv: hex(randomBytes(12)) };
  const c = createCipheriv('aes-256-gcm', deriveKey(pass, unhex(head.salt), head), unhex(head.iv));
  c.setAAD(Buffer.from(head.holds.join()));
  return { ...head, data: hex(Buffer.concat([c.update(JSON.stringify(keys)), c.final(), c.getAuthTag()])) };
}
function unprotect(k, pass) {
  const data = unhex(k.data);
  const d = createDecipheriv('aes-256-gcm', deriveKey(pass, unhex(k.salt), k), unhex(k.iv), { authTagLength: 16 });
  d.setAAD(Buffer.from(k.holds.join()));
  d.setAuthTag(data.subarray(-16));
  return JSON.parse(Buffer.concat([d.update(data.subarray(0, -16)), d.final()]).toString());
}
async function readKeys(file) {
  if (!existsSync(file)) fail(`${file} not found.`);
  const k = readJson(file);
  if (!k.cipher) return k;
  const pass = await passphrase(`Passphrase for ${file} (${k.holds.join(', ')}): `);
  try { return unprotect(k, pass); } catch { return fail('Wrong passphrase, or the file is damaged.'); }
}
// All keys from the files given with --key, or from the usual places.
async function loadKeys() {
  let files = process.argv.flatMap((a, i, all) => (a === '--key' && all[i + 1] ? [all[i + 1]] : []));
  if (!files.length) files = existsSync(keyPath('private.json')) ? [keyPath('private.json')] : Object.values(ALGS).map((a) => keyPath(a.file)).filter(existsSync);
  if (!files.length) fail('No private key found. Run keygen, or name the file with --key.');
  const keys = {};
  for (const f of files) Object.assign(keys, await readKeys(f));
  return keys;
}

// ---- the signed manifest and the index for the website
function addToIndex(manifest, outDir) {
  const relFile = join(root, 'site', 'releases.json');
  const releases = existsSync(relFile) ? readJson(relFile) : [];
  const base = outDir.replace(/^.*?site\//, '');
  // Translated notes for the website (Releases tab). The index only: the signed manifest keeps `note`.
  const notes = Object.fromEntries(['cs', 'pl', 'en'].map((l) => [l, arg(`note-${l}`, undefined)]).filter(([, v]) => v));
  releases.unshift({ ...manifest, ...(Object.keys(notes).length ? { notes } : {}), path: base });
  writeFileSync(relFile, JSON.stringify(releases, null, 2) + '\n');
}
// A complete image for a first flash: bootloader, partition table at 0x8000 and, at the end, the application.
const isComplete = (image) => image.length > 0x8022 && image.readUInt16LE(0x8000) === 0x50aa && image.readUInt16LE(0x8020) === 0x50aa;
const saveSignatures = (outDir, sig) => writeFileSync(join(outDir, 'manifest.sig'), JSON.stringify(sig, null, 2) + '\n');
const missingFrom = (sig) => Object.keys(ALGS).filter((alg) => !sig[alg]);

const [cmd, ...rest] = process.argv.slice(2);

if (cmd === 'keygen') {
  const keyFile = arg('out', keyPath('private.json'));
  if (existsSync(keyFile) && !process.argv.includes('--force')) {
    console.error(`${keyFile} exists. Use --force to overwrite.`);
    process.exit(1);
  }
  const pq = ml_dsa65.keygen(randomBytes(32));
  const edSecret = ed25519.utils.randomSecretKey();
  const edPublic = ed25519.getPublicKey(edSecret);
  mkdirSync(dirname(keyFile), { recursive: true });
  writeFileSync(keyFile, JSON.stringify({ 'ML-DSA-65': hex(pq.secretKey), Ed25519: hex(edSecret) }, null, 2), { mode: 0o600 });
  const pub = { 'ML-DSA-65': hex(pq.publicKey), Ed25519: hex(edPublic) };
  writeFileSync(join(root, 'site', 'pubkey.json'), JSON.stringify(pub, null, 2) + '\n');
  console.log('Private key  ->', keyFile, '(keep offline, never commit; `split` separates the two keys)');
  console.log('Public key   -> site/pubkey.json');
  for (const [alg, k] of Object.entries(pub)) console.log(`Fingerprint ${alg}: ${sha512(unhex(k))}`);
} else if (cmd === 'split') {
  const keys = await loadKeys();
  if (missingFrom(keys).length) fail(`The key file has no ${missingFrom(keys).join(', ')} key.`);
  const test = randomBytes(32), pub = publicKeys();
  for (const alg of Object.keys(ALGS))
    if (pub[alg] && !verifies(alg, hex(signWith(alg, keys[alg], test)), test, pub)) fail(`The ${alg} key does not belong to ${pubFile}.`);
  const out = arg('out-dir', keyPath(''));
  for (const { file } of Object.values(ALGS)) if (existsSync(join(out, file))) fail(`${join(out, file)} exists.`);
  mkdirSync(out, { recursive: true });
  for (const [alg, { file }] of Object.entries(ALGS)) {
    const path = join(out, file), pass = await newPassphrase(`the ${alg} key`);
    writeFileSync(path, JSON.stringify(protect({ [alg]: keys[alg] }, pass), null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    if (unprotect(readJson(path), pass)[alg] !== keys[alg]) fail(`${path} cannot be read back.`);
  }
  console.log(`Wrote ${Object.values(ALGS).map((a) => join(out, a.file)).join(' and ')}, and read both back.`);
  console.log('Keep them on two devices, make backups, and then delete the file with both keys and every copy of it.');
} else if (cmd === 'sign') {
  const [bin, outDir] = rest;
  if (!bin || !outDir) { console.error('usage: sign <firmware.bin> <outDir> --version X --board Y --commit SHA [--factory <firmware.factory.bin>]'); process.exit(1); }
  // The application is always the first file: units and phone apps take that one as the update.
  const app = readFileSync(bin), factory = arg('factory', undefined);
  if (isComplete(app)) fail(`${bin} is a complete image for a first flash, a unit cannot take it as an update. Name the application here and this file with --factory.`);
  const images = { 'firmware.bin': app };
  if (factory) {
    const complete = readFileSync(factory);
    if (!isComplete(complete) || !complete.subarray(-app.length).equals(app)) fail(`${factory} is not the complete image of ${bin}.`);
    images['firmware.factory.bin'] = complete;
  }
  const priv = await loadKeys();
  const manifest = {
    name: 'holdline',
    version: arg('version', '0.0.0'),
    board: arg('board', 'unknown'),
    upstream_commit: arg('commit', 'unknown'),
    built_at: new Date().toISOString(),
    signature_algs: ['ML-DSA-65', 'Ed25519'],
    files: Object.entries(images).map(([name, data]) => ({ name, size: data.length, sha512: sha512(data) })),
    note: arg('note', undefined),
  };
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n');
  const sig = {}, pub = publicKeys();
  for (const alg of Object.keys(ALGS))
    if (priv[alg]) {
      sig[alg] = hex(signWith(alg, priv[alg], manifestBytes));
      if (!verifies(alg, sig[alg], manifestBytes, pub)) fail(`The ${alg} key does not belong to ${pubFile}: the website and the units would refuse this release. Nothing signed.`);
    }
  mkdirSync(outDir, { recursive: true });
  for (const [name, data] of Object.entries(images)) writeFileSync(join(outDir, name), data);
  writeFileSync(join(outDir, 'manifest.json'), manifestBytes);
  saveSignatures(outDir, sig);
  const missing = missingFrom(sig), names = Object.keys(images).join(' and ');
  if (missing.length) {
    console.log(`Half signed ${names} -> ${outDir}. The ${missing.join(', ')} signature is missing, so it is not in site/releases.json yet.`);
    console.log(`Take the directory to the other key and run: node tools/sign.mjs cosign ${outDir} --key <file>`);
  } else {
    addToIndex(manifest, outDir);
    console.log(`Signed ${names} -> ${outDir}`);
  }
} else if (cmd === 'cosign') {
  const [outDir] = rest;
  if (!outDir || outDir.startsWith('--')) fail('usage: cosign <outDir> --key <file>');
  const manifestBytes = new Uint8Array(readFileSync(join(outDir, 'manifest.json')));
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  const sig = readJson(join(outDir, 'manifest.sig'));
  const pub = publicKeys();
  // Do not add a signature to anything but a release that the other key has signed and that is complete.
  if (!Object.keys(sig).length) fail('There is no first signature.');
  for (const alg of Object.keys(sig)) if (!ALGS[alg] || !verifies(alg, sig[alg], manifestBytes, pub)) fail(`The ${alg} signature is not valid for ${pubFile}.`);
  for (const f of manifest.files) {
    const data = readFileSync(join(outDir, basename(f.name)));
    if (data.length !== f.size || sha512(data) !== f.sha512) fail(`${f.name} does not match the manifest.`);
  }
  const before = missingFrom(sig);
  if (!before.length) fail('Both signatures are there already.');
  console.log(`version ${manifest.version}, board ${manifest.board}, upstream ${manifest.upstream_commit}, built ${manifest.built_at}`);
  for (const f of manifest.files) console.log(`${f.name}  sha512 ${f.sha512}`);
  console.log('Compare the hash with your own build before you go on.');
  const priv = await loadKeys();
  if (!before.some((alg) => priv[alg])) fail(`This key file has no ${before.join(', ')} key.`);
  for (const alg of before)
    if (priv[alg]) {
      sig[alg] = hex(signWith(alg, priv[alg], manifestBytes));
      if (!verifies(alg, sig[alg], manifestBytes, pub)) fail(`This ${alg} key does not belong to ${pubFile}.`);
    }
  saveSignatures(outDir, sig);
  if (missingFrom(sig).length) console.log(`Signed. Still missing: ${missingFrom(sig).join(', ')}`);
  else {
    addToIndex(manifest, outDir);
    console.log(`Signed ${outDir}; both signatures are valid.`);
  }
} else {
  console.log('usage: node tools/sign.mjs keygen | split | sign <firmware.bin> <outDir> [--factory <firmware.factory.bin>] [--version --board --commit --note --note-cs --note-pl --note-en] | cosign <outDir>   [--key <file> [--key <file>]]');
}
input?.rl.close();
