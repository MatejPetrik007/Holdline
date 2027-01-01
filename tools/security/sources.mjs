// What Holdline depends on, and the public databases that list known bugs in it.
// Needs no npm packages and no keys. Used by watch.mjs.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { scanGuidance } from './guidance.mjs';

const OSV = 'https://api.osv.dev/v1';
const NVD = 'https://services.nvd.nist.gov/rest/json/cves/2.0';
const GITHUB = 'https://api.github.com';

// Projects inside the firmware whose version upstream Meshtastic chooses, not UPSTREAM.
const EMBEDDED_REPOS = ['espressif/esp-idf', 'espressif/arduino-esp32', 'jgromes/RadioLib', 'h2zero/NimBLE-Arduino'];
// NVD puts a wildcard after each word, so ESP32 also finds ESP32-S3. "LoRa" is left out: it finds AI models.
const NVD_KEYWORDS = ['ESP32', 'ESP-IDF', 'Espressif', 'Meshtastic', 'RadioLib', 'NimBLE', 'Semtech', 'Heltec', 'LilyGO'];
const MAX_AGE_DAYS = 730; // for sources that cannot tell whether our version is affected
const SECURITY_WORDS = /secur|\bCVE-|GHSA-|vulnerab|overflow|out[- ]of[- ]bounds|use[- ]after[- ]free|malform|spoof|\bcrash/i;

export const read = (root, path) => readFileSync(join(root, path), 'utf8');

export function readPins(root) {
  return Object.fromEntries(read(root, 'firmware/household/UPSTREAM').split('\n')
    .map((l) => /^([A-Z]+_[A-Z]+)=(\S+)$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2]]));
}

// ---- versions

const numbers = (s) => /(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(s)?.slice(1).map((n) => Number(n ?? 0));

export function compareVersions(a, b) {
  const [x, y] = [numbers(a), numbers(b)];
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return Math.sign(x[i] - y[i]);
  return 0;
}

// Is `version` inside a range such as ">= 2.5.0, < 2.7.23.b246bcd"? null = cannot tell.
export function inRange(version, range) {
  const parts = String(range ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return null;
  let unsure = false;
  for (const part of parts) {
    const m = /^(<=|>=|<|>|={0,2})\s*v?(\d+(?:\.\d+){0,2})([.\-+]\S*)?$/.exec(part);
    if (!m) return null;
    const c = compareVersions(version, m[2]);
    if (c === null) return null;
    // Meshtastic adds the commit to the version. Two builds of the same number cannot be ordered.
    if (c === 0 && m[3] && !version.replace(/^v/, '').startsWith(m[2] + m[3])) { unsure = true; continue; }
    const ok = { '<': c < 0, '<=': c <= 0, '>': c > 0, '>=': c >= 0 }[m[1]] ?? c === 0;
    if (!ok) return false;
  }
  return unsure ? null : true;
}

// The same question for an OSV record, whose ranges are lists of events.
export function osvAffects(vuln, name, version) {
  for (const a of vuln.affected ?? []) {
    if (a.package?.name?.toLowerCase() !== name.toLowerCase()) continue;
    if (a.versions?.some((v) => v.replace(/^v/, '') === version)) return true;
    for (const range of a.ranges ?? []) {
      if (range.type === 'GIT') continue;
      let hit = false;
      for (const e of range.events) {
        if (e.introduced !== undefined && (e.introduced === '0' || compareVersions(version, e.introduced) >= 0)) hit = true;
        if (e.fixed !== undefined && compareVersions(version, e.fixed) >= 0) hit = false;
        if (e.last_affected !== undefined && compareVersions(version, e.last_affected) > 0) hit = false;
      }
      if (hit) return true;
    }
  }
  return false;
}

// ---- what we use

export function inventory(root) {
  const found = new Map();
  const add = (ecosystem, prefix, name, version, dir = '') => {
    const component = `${prefix}:${name}`;
    found.set(`${component}@${version}`, { component, name, version, ecosystem, dir });
  };
  for (const dir of ['', 'tools/security']) {
    for (const [path, p] of Object.entries(JSON.parse(read(root, join(dir, 'package-lock.json'))).packages)) {
      if (path) add('npm', 'npm', p.name ?? path.split('node_modules/').pop(), p.version, dir);
    }
  }
  for (const script of Object.values(JSON.parse(read(root, 'package.json')).scripts ?? {})) {
    for (const m of script.matchAll(/((?:@[\w.-]+\/)?[\w.-]+)@(\d+\.\d+\.\d+)/g)) add('npm', 'npm', m[1], m[2]); // npx tool@1.2.3
  }
  for (const file of ['requirements-build.txt', 'constraints-build.txt']) {
    for (const m of read(root, `firmware/household/${file}`).matchAll(/^([\w.-]+)==(\S+)/gm)) add('PyPI', 'pypi', m[1], m[2]);
  }
  for (const m of read(root, 'app/flutter/pubspec.lock').matchAll(/^ {2}([\w]+):\n(?: {4}.*\n)*? {4}source: hosted\n {4}version: "([^"]+)"/gm)) add('Pub', 'pub', m[1], m[2]);
  const toml = read(root, 'app/android/gradle/libs.versions.toml');
  for (const m of toml.matchAll(/module = "([^"]+)", version\.ref = "([^"]+)"/g)) {
    add('Maven', 'maven', m[1], new RegExp(`^${m[2]} = "([^"]+)"`, 'm').exec(toml)[1]);
  }
  for (const file of readdirSync(join(root, '.github/workflows'))) {
    for (const m of read(root, `.github/workflows/${file}`).matchAll(/uses:\s*([\w.-]+\/[\w.-]+)[\w./-]*@[0-9a-f]{40}\s*#\s*v(\d[\w.]*)/g)) {
      add('GitHub Actions', 'action', m[1], m[2]);
    }
  }
  const pins = readPins(root);
  for (const key of Object.keys(pins).filter((k) => k.endsWith('_REPO'))) {
    const name = key.slice(0, -5);
    const version = (pins[`${name}_TAG`] ?? pins[`${name}_COMMIT`]).replace(/^v/, '');
    found.set(name, {
      component: `upstream:${name}`, name, version, commit: pins[`${name}_COMMIT`],
      tagged: `${name}_TAG` in pins, repo: pins[key].replace('https://github.com/', ''),
    });
  }
  return [...found.values()];
}

// ---- databases

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function request(url, options = {}, { tries = 4, wait = 8000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    let failure;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000), ...options });
      if (res.ok) return res;
      failure = Object.assign(new Error(`HTTP ${res.status} from ${new URL(url).host}`), { status: res.status });
      if (![403, 408, 429].includes(res.status) && res.status < 500) throw failure;
    } catch (e) {
      failure = e;
      if (e.status && ![403, 408, 429].includes(e.status) && e.status < 500) throw e;
    }
    if (attempt >= tries) throw failure;
    await sleep(wait * attempt);
  }
}
const postJson = (url, body) => request(url, { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }).then((r) => r.json());

const cut = (s, n = 3000) => (s && s.length > n ? `${s.slice(0, n)} [...]` : s || '');
const tooOld = (date) => Date.now() - Date.parse(date) > MAX_AGE_DAYS * 86400e3;

async function scanOsv(items) {
  // OSV cannot order the versions of actions, so for them ask about every version and compare here.
  let open = items.map((item) => ({
    item,
    query: item.commit ? { commit: item.commit }
      : { package: { name: item.name, ecosystem: item.ecosystem }, ...(item.ecosystem !== 'GitHub Actions' && { version: item.version }) },
  }));
  const hits = new Map(); // id -> items
  while (open.length) {
    const { results } = await postJson(`${OSV}/querybatch`, { queries: open.map((o) => o.query) });
    results.forEach((r, i) => r.vulns?.forEach((v) => hits.set(v.id, (hits.get(v.id) ?? new Set()).add(open[i].item))));
    open = open.flatMap((o, i) => (results[i].next_page_token ? [{ ...o, query: { ...o.query, page_token: results[i].next_page_token } }] : []));
  }
  const out = [];
  for (const [id, used] of hits) {
    const v = await request(`${OSV}/vulns/${id}`).then((r) => r.json());
    if (v.withdrawn) continue;
    for (const item of used) {
      if (item.ecosystem === 'GitHub Actions' && !osvAffects(v, item.name, item.version)) continue;
      const events = (v.affected ?? []).flatMap((a) => a.ranges ?? []).filter((r) => item.commit || r.type !== 'GIT').flatMap((r) => r.events);
      out.push({
        id, aliases: v.aliases ?? [], component: item.component, version: item.version, title: v.summary || id,
        severity: v.database_specific?.severity?.toLowerCase() || v.severity?.[0]?.score || 'unknown',
        fixed: [...new Set(events.map((e) => e.fixed).filter(Boolean))], published: v.published,
        url: `https://osv.dev/vulnerability/${id}`, details: cut(v.details),
      });
    }
  }
  return out;
}

async function github(path) {
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'holdline-security-watch' };
  const token = process.env.GITHUB_TOKEN;
  if (!token) return request(GITHUB + path, { headers });
  // The workflow's token belongs to this repository; if it is refused for another one, ask without it.
  return request(GITHUB + path, { headers: { ...headers, authorization: `Bearer ${token}` } }, { tries: 1 })
    .catch(() => request(GITHUB + path, { headers }));
}

async function githubPages(path) {
  const all = [];
  while (path) {
    const res = await github(path);
    all.push(...(await res.json()));
    path = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1].replace(GITHUB, '');
  }
  return all;
}

// `cleared` collects the ids that a project itself says do not affect our version, so that NVD does not bring them back.
async function scanAdvisories(repo, pin, cleared) {
  const out = [];
  for (const a of await githubPages(`/repos/${repo}/security-advisories?state=published&per_page=100`)) {
    const ranges = (a.vulnerabilities ?? []).map((v) => v.vulnerable_version_range);
    const verdicts = pin?.tagged ? ranges.map((r) => inRange(pin.version, r)) : [];
    if (verdicts.length && verdicts.every((v) => v === false)) {
      [a.ghsa_id, a.cve_id].filter(Boolean).forEach((id) => cleared.add(id));
      continue;
    }
    if (!verdicts.includes(true) && tooOld(a.published_at)) continue;
    out.push({
      id: a.ghsa_id, aliases: [a.cve_id].filter(Boolean), component: pin?.component ?? `embedded:${repo}`,
      version: pin?.version ?? '', title: a.summary, severity: a.severity ?? 'unknown',
      fixed: (a.vulnerabilities ?? []).map((v) => v.patched_versions).filter(Boolean), published: a.published_at,
      url: a.html_url, details: cut(`Affected: ${ranges.filter(Boolean).join('; ') || 'not stated'}\n\n${a.description ?? ''}`),
    });
  }
  return out;
}

// Bugs that were fixed upstream without an advisory: releases newer than our pin whose notes sound like security.
// `newer` collects the newest one of each project, whatever its notes say.
async function scanReleases(repo, pin, newer) {
  if (!pin.tagged) return [];
  const releases = (await (await github(`/repos/${repo}/releases?per_page=50`)).json())
    .filter((r) => !r.draft && compareVersions(r.tag_name, pin.version) === 1);
  const newest = [...releases].sort((a, b) => a.prerelease - b.prerelease || compareVersions(b.tag_name, a.tag_name))[0];
  if (newest) newer.push({ repo, ours: pin.version, tag: newest.tag_name, prerelease: Boolean(newest.prerelease), published: newest.published_at, url: newest.html_url });
  return releases.flatMap((r) => {
    const lines = (r.body ?? '').split('\n').filter((l) => SECURITY_WORDS.test(l));
    return lines.length ? [{
      id: `${repo}@${r.tag_name}`, aliases: [], component: pin.component, version: pin.version,
      title: `Release notes of ${r.tag_name} mention possible security fixes`, severity: 'unknown', fixed: [r.tag_name],
      published: r.published_at, url: r.html_url, details: cut(lines.join('\n')),
    }] : [];
  });
}

async function scanNvd(pause = 6500) { // NVD allows 5 requests in 30 seconds without a key
  const out = new Map();
  for (const [i, word] of NVD_KEYWORDS.entries()) {
    if (i) await sleep(pause);
    const { vulnerabilities } = await request(`${NVD}?keywordSearch=${encodeURIComponent(word)}&noRejected`).then((r) => r.json());
    for (const { cve } of vulnerabilities) {
      if (tooOld(cve.published)) continue;
      const m = cve.metrics ?? {};
      const score = (m.cvssMetricV40 ?? m.cvssMetricV31 ?? m.cvssMetricV30 ?? [])[0]?.cvssData;
      const cpes = (cve.configurations ?? []).flatMap((c) => c.nodes).flatMap((n) => n.cpeMatch ?? []).filter((c) => c.vulnerable)
        .map((c) => `${c.criteria} ${c.versionStartIncluding ? `>= ${c.versionStartIncluding} ` : ''}${c.versionEndExcluding ? `< ${c.versionEndExcluding}` : ''}${c.versionEndIncluding ? `<= ${c.versionEndIncluding}` : ''}`.trim());
      const text = cve.descriptions.find((d) => d.lang === 'en')?.value ?? '';
      out.set(cve.id, {
        id: cve.id, aliases: (cve.references ?? []).map((r) => /GHSA(?:-[0-9a-z]{4}){3}/.exec(r.url)?.[0]).filter(Boolean),
        component: 'hardware', version: '', title: cut(text, 140), severity: score?.baseSeverity?.toLowerCase() ?? 'unknown', fixed: [],
        published: cve.published, url: `https://nvd.nist.gov/vuln/detail/${cve.id}`, details: cut([text, ...cpes.slice(0, 15)].join('\n')),
      });
    }
  }
  return [...out.values()];
}

// ---- everything together

// One bug is often listed in several places under several names. The first one stays: OSV, then the project, then NVD.
export function dedupe(candidates, cleared = new Set()) {
  const seen = new Map(); // id or alias -> components
  return candidates.filter((c) => {
    const names = [c.id, ...c.aliases];
    if (c.component === 'hardware' && names.some((n) => cleared.has(n) || seen.has(n))) return false;
    if (names.some((n) => seen.get(n)?.has(c.component))) return false;
    names.forEach((n) => seen.set(n, (seen.get(n) ?? new Set()).add(c.component)));
    return true;
  });
}

export async function scan(root, { nvdPause, isKnown = () => false } = {}) {
  const items = inventory(root);
  const pins = items.filter((i) => i.commit);
  const cleared = new Set();
  const problems = {}; // source -> what went wrong; one broken database must not hide the others
  const attempt = async (source, work) => {
    try { return await work(); } catch (e) { problems[source] = e.message; return []; }
  };
  const guidance = await scanGuidance(root, { attempt, request, isKnown });
  const osv = await attempt('OSV', () => scanOsv(items));
  const advisories = [];
  const releases = [];
  for (const pin of pins) {
    advisories.push(...await attempt(`GitHub: ${pin.repo}`, async () => [
      ...await scanAdvisories(pin.repo, pin, cleared), ...await scanReleases(pin.repo, pin, releases)]));
  }
  for (const repo of EMBEDDED_REPOS) advisories.push(...await attempt(`GitHub: ${repo}`, () => scanAdvisories(repo, null, cleared)));
  const nvd = await attempt('NVD', () => scanNvd(nvdPause));
  nvd.sort((a, b) => b.published.localeCompare(a.published));
  return { items, candidates: dedupe([...guidance, ...osv, ...advisories, ...nvd], cleared), problems, releases };
}
