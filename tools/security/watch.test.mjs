// node --test tools/security/watch.test.mjs      (no network, no keys)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { editFile, publishable, setVersion } from './agent.mjs';
import { articles, compareWithNist, cryptoUses, isAboutCrypto } from './guidance.mjs';
import { compose, mime, requireMail } from './report.mjs';
import { dedupe, inRange, inventory, osvAffects, scan } from './sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('version ranges, as the Meshtastic advisories write them', () => {
  const ours = '2.8.2.4c89b69';
  for (const r of ['< 2.4.1', '< 2.7.23.b246bcd', '>= 2.5.0, <= 2.5.18', '> 2.5.0, < 2.6.11', '< 2.8.2']) assert.equal(inRange(ours, r), false, r);
  for (const r of ['<= 2.8.2', '< 2.8.3.65961e2', '>= 2.7, < 2.8.4', '= 2.8.2.4c89b69']) assert.equal(inRange(ours, r), true, r);
  for (const r of ['', undefined, 'all versions', '< 2.8.2.d5f1619', '< 4086e2b5f61615a8']) assert.equal(inRange(ours, r), null, String(r));
});

test('OSV events for GitHub Actions', () => {
  const vuln = { affected: [{ package: { name: 'actions/download-artifact' }, ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '4.0.0' }, { fixed: '4.1.3' }] }] }] };
  assert.equal(osvAffects(vuln, 'actions/download-artifact', '4.1.2'), true);
  assert.equal(osvAffects(vuln, 'actions/download-artifact', '4.1.3'), false);
  assert.equal(osvAffects(vuln, 'actions/download-artifact', '3.0.0'), false);
  assert.equal(osvAffects(vuln, 'actions/checkout', '4.1.2'), false);
});

test('the inventory finds every kind of pin', () => {
  const found = inventory(root).map((i) => i.component);
  for (const c of ['pub:universal_ble', 'maven:org.bouncycastle:bcprov-jdk18on', 'npm:esbuild', 'npm:http-server', 'npm:@noble/post-quantum', 'pypi:pioarduino', 'action:actions/checkout',
    'upstream:MESHTASTIC', 'upstream:CRYPTO', 'upstream:MLDSA', 'upstream:MLKEM']) assert.ok(found.includes(c), c);
});

// The shape of https://csrc.nist.gov/csrc/media/Projects/crypto-transitions/data/crypto-status.json on 30 December 2026
const ends = [{ status: 'deprecated', until: '2027-12-31' }, { status: 'disallowed', from: '2028-01-01' }];
const fine = [{ status: 'acceptable' }];
const catalogue = (mldsa = fine) => ({
  records: [
    { name: 'EdDSA', status: [{ uses: ['sign'], parameters: { curve: ['edwards25519'] }, timeline: ends }, { uses: ['sign'], parameters: { curve: ['edwards448'] }, timeline: fine }] },
    { name: 'ECDH', status: [{ uses: ['ke-initiate'], parameters: { curve: ['P-256'] }, timeline: ends }] },
    { name: 'ML-DSA', parameters: { parameter_set: ['ML-DSA-65'] }, status: [{ uses: ['sign', 'verify'], timeline: mldsa }] },
    { name: 'ML-KEM', parameters: { parameter_set: ['ML-KEM-768'] }, status: [{ uses: ['key-establish'], timeline: fine }] },
    { name: 'SHA-256', status: [{ uses: ['sign'], timeline: fine }] },
  ],
});

test('a use of cryptography is reported when nothing accepted is left in it', () => {
  const uses = cryptoUses(root);
  const found = compareWithNist(uses, catalogue()).map((c) => c.component);
  const alone = uses.filter((u) => u.components.length === 1 && /Ed25519|X25519|P-256/.test(u.version)).map((u) => u.component);
  assert.deepEqual(found, alone);
  assert.ok(!found.includes('crypto:root-signature') && !found.includes('crypto:unit-key')); // hybrids hold
  assert.ok(compareWithNist(uses, catalogue(ends)).some((c) => c.component === 'crypto:release-signature')); // until both halves fall
  assert.throws(() => compareWithNist(uses, { records: [] }), /new format/);
});

test('news: the articles about cryptography, from a page and from a feed', () => {
  const page = '<a href="/News/2026/accelerating-cryptographic-algorithm-transition"> <h4>Cryptographic Algorithm&nbsp;Transition Timelines</h4></a>'
    + '<a href="/News/2026/accelerating-cryptographic-algorithm-transition">More</a><a href="/News/2026/privacy-framework-1-1">Privacy</a><a href="/about">x</a>';
  const nist = articles({ url: 'https://csrc.nist.gov/news', article: /\/News\/20\d\d\/[\w-]+$/i }, page);
  assert.equal(nist.length, 2);
  assert.deepEqual(nist.filter(isAboutCrypto), [{ url: 'https://csrc.nist.gov/News/2026/accelerating-cryptographic-algorithm-transition', title: 'Cryptographic Algorithm Transition Timelines' }]);
  const feed = '<rss><item><title><![CDATA[Weak encryption in X]]></title><link>https://www.cisa.gov/news-events/x</link></item></rss>';
  assert.equal(articles({ url: 'https://www.cisa.gov/a.xml', article: /news-events\/./ }, feed)[0].title, 'Weak encryption in X');
  assert.ok(isAboutCrypto({ title: '', url: 'https://nukib.gov.cz/cs/infoservis/aktuality/2500-nukib-vydal-doporuceni-pro-modernizaci-kryptografie' }));
});

test('what may become a public pull request', () => {
  assert.ok(publishable('package-lock.json', false));
  assert.ok(!publishable('firmware/household/core/hl_trust.cpp', false));
  assert.ok(publishable('firmware/household/core/hl_trust.cpp', true));
  for (const f of ['.github/workflows/firmware.yml', 'site/pubkey.json', 'app/ios/Holdline/pubkey.json', 'firmware/household/keys/dev-roots.json', 'tools/security/watch.mjs', 'tools/sign.mjs']) {
    assert.ok(!publishable(f, true), f);
  }
});

test('one bug listed in three places is reported once', () => {
  const c = (id, component, aliases = []) => ({ id, component, aliases });
  const kept = dedupe([
    c('GHSA-1', 'upstream:MESHTASTIC', ['CVE-1']), c('CVE-1', 'upstream:MESHTASTIC'), c('CVE-1', 'hardware'), c('CVE-2', 'hardware'), c('CVE-3', 'hardware', ['GHSA-3']),
  ], new Set(['GHSA-3']));
  assert.deepEqual(kept.map((k) => k.id), ['GHSA-1', 'CVE-2']);
});

test('a scan combines the databases and survives one that is down', async (t) => {
  const now = new Date().toISOString();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const { host, pathname, searchParams } = new URL(url);
    if (pathname.endsWith('/crypto-status.json')) return json(catalogue());
    if (url === 'https://csrc.nist.gov/news') return new Response('<a href="/News/2026/new-quantum-advice">New quantum advice</a>');
    if (pathname === '/News/2026/new-quantum-advice') return new Response('<nav>menu</nav><main><h1>Advice</h1><script>x</script> Stop using  it.</main>');
    if (/nsa\.gov|cisa\.gov|nukib\.gov\.cz/.test(host)) return new Response('<p>rebuilt</p>');
    if (pathname === '/v1/querybatch') {
      return json({ results: JSON.parse(options.body).queries.map((q) => (q.package?.name === 'esbuild' ? { vulns: [{ id: 'GHSA-esb' }] } : {})) });
    }
    if (pathname === '/v1/vulns/GHSA-esb') {
      return json({ id: 'GHSA-esb', summary: 'esbuild bug', details: 'x', published: now, database_specific: { severity: 'HIGH' },
        affected: [{ package: { name: 'esbuild' }, ranges: [{ type: 'SEMVER', events: [{ introduced: '0' }, { fixed: '99.0.0' }] }] }] });
    }
    if (host === 'services.nvd.nist.gov') {
      const cve = (id, value) => ({ cve: { id, published: now, descriptions: [{ lang: 'en', value }], references: [] } });
      return json({ vulnerabilities: searchParams.get('keywordSearch') === 'Meshtastic' ? [cve('CVE-old', 'old'), cve('CVE-chip', 'chip')] : [] });
    }
    if (pathname === '/repos/meshtastic/firmware/security-advisories') {
      const advisory = (n, cve_id, range) => ({ ghsa_id: `GHSA-${n}`, cve_id, summary: n, severity: 'high', published_at: now, html_url: 'u', vulnerabilities: [{ vulnerable_version_range: range }] });
      return json([advisory('old', 'CVE-old', '< 2.7.23.b246bcd'), advisory('new', null, '< 99.0.0')]);
    }
    if (pathname === '/repos/meshtastic/firmware/releases') {
      return json([{ tag_name: 'v99.0.0.abcdef0', published_at: now, html_url: 'u', body: '- New screen\n- Fix buffer overflow in router' }, { tag_name: 'v2.0.0.aaaaaaa', body: 'security' }]);
    }
    if (pathname.startsWith('/repos/jgromes/')) return json({}, 404);
    return json([]);
  });
  const { candidates, problems } = await scan(root, { nvdPause: 0 });
  const guidance = candidates.filter((c) => /^crypto:|^guidance$/.test(c.component));
  assert.ok(guidance.some((c) => c.component === 'crypto:alert-signature' && c.version === 'Ed25519: deprecated until 2027-12-31, disallowed from 2028-01-01'));
  assert.equal(guidance.at(-1).details, 'Advice Stop using it.');
  candidates.splice(0, guidance.length);
  assert.deepEqual(candidates.map((c) => c.id), ['GHSA-esb', 'GHSA-new', 'meshtastic/firmware@v99.0.0.abcdef0', 'CVE-chip']);
  assert.equal(candidates[2].details, '- Fix buffer overflow in router');
  assert.deepEqual(Object.keys(problems), ['News: NSA', 'News: CISA', 'News: NUKIB', 'GitHub: jgromes/RadioLib']);
});

test('an agent can edit code, but not pins, keys, this tool or anything outside', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'holdline-test-'));
  t.after(() => rmSync(dir, { recursive: true }));
  for (const [f, text] of [['tools/a.mjs', 'one two two'], ['firmware/household/UPSTREAM', 'x'], ['tools/security/agent.mjs', 'x'], ['site/pubkey.json', 'x'], ['.git/config', 'x']]) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  symlinkSync('/etc/hostname', join(dir, 'link'));
  const edit = (path, old_text = 'x') => () => editFile(dir, { path, old_text, new_text: '$& 1' });
  edit('tools/a.mjs', 'one')();
  assert.equal(readFileSync(join(dir, 'tools/a.mjs'), 'utf8'), '$& 1 two two');
  assert.throws(edit('tools/a.mjs', 'two'), /occurs 2 times/);
  for (const f of ['firmware/household/UPSTREAM', 'tools/security/agent.mjs', 'site/pubkey.json', 'tools/../site/pubkey.json']) assert.throws(edit(f), /cannot be edited/, f);
  for (const f of ['../outside', '.git/config', 'link']) assert.throws(edit(f), /outside|does not exist/, f);
  await assert.rejects(setVersion(root, { target: 'npm:left-pad', version: '1.0.0' }), /not something/);
  await assert.rejects(setVersion(root, { target: 'npm:esbuild', version: '1.0.0 --registry=x' }), /not a version/);
});

test('an agent that only judges gets no tool that changes something', () => {
  const ask = (...args) => {
    const input = [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' },
      { id: 3, method: 'tools/call', params: { name: 'edit_file', arguments: { path: 'nothing', old_text: 'a', new_text: 'b' } } }].map((m) => JSON.stringify(m)).join('\n');
    const [, list, call] = spawnSync(process.execPath, [join(root, 'tools/security/mcp.mjs'), root, ...args], { input, encoding: 'utf8' }).stdout.trim().split('\n').map((l) => JSON.parse(l));
    return [list.result.tools.map((t) => t.name), call.result.content[0].text];
  };
  assert.deepEqual(ask(), [['list_files', 'read_file', 'search'], 'no tool edit_file']);
  assert.deepEqual(ask('--write'), [['list_files', 'read_file', 'search', 'edit_file', 'set_version', 'run_checks'], 'nothing does not exist']);
});

test('the e-mail', () => {
  assert.throws(() => requireMail({ SMTP_HOST: 'h' }), /SMTP_USER, SMTP_PASSWORD/);
  const { subject, text } = compose({
    kind: 'známe chyby', cleared: ['CVE-9'], problems: { NVD: 'HTTP 503' },
    groups: [{ title: 'esbuild 0.25.10', severity: 'high', findings: [{ ids: 'GHSA-1', url: 'https://x', why: 'Dôvod', action: 'Aktualizovať' }], fix: { files: ['package.json'], passed: true, proposal: 'https://p' } }],
  });
  assert.equal(subject, '[Holdline] známe chyby: 1, najvyššia závažnosť vysoká');
  for (const part of ['Dôvod', 'Aktualizovať', 'https://p', 'Testy: prešli', 'CVE-9', 'HTTP 503']) assert.ok(text.includes(part), part);
  const mail = mime({ from: 'a@holdline.cz', subject: 'á\r\nBcc: x@example.com', text, attachments: [{ name: 'a.patch', data: 'diff' }] });
  assert.ok(!/^Bcc:/m.test(mail));
  assert.ok(mail.split('\r\n').every((l) => l.length < 998));
  assert.ok(mail.includes(Buffer.from('diff').toString('base64')));
});
