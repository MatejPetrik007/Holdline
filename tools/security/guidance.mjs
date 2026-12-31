// What the authorities say about the cryptography that Holdline uses (firmware/crypto.json).
// NIST keeps the status of every algorithm in one file with dates, so that part is compared exactly. The news of
// NSA, NIST, CISA and NUKIB is only searched for words here; an agent then reads what it means.
import { read } from './sources.mjs';

const CATALOGUE = 'https://csrc.nist.gov/csrc/media/Projects/crypto-transitions/data/crypto-status.json';
const TIMELINES = 'https://csrc.nist.gov/projects/crypto-transitions/timelines';
const NEWS = [
  { name: 'NSA', url: 'https://www.nsa.gov/Press-Room/Press-Releases-Statements/', article: /\/Press-Release-View\/Article\/\d+\//i },
  { name: 'NIST', url: 'https://csrc.nist.gov/news', article: /\/News\/20\d\d\/[\w-]+$/i },
  { name: 'CISA', url: 'https://www.cisa.gov/cybersecurity-advisories/all.xml', article: /\/(news-events|cybersecurity-advisories)\/./i },
  { name: 'NUKIB', url: 'https://nukib.gov.cz/cs/infoservis/aktuality/', article: /\/infoservis\/aktuality\/\d+-/i },
];
const ABOUT_CRYPTO = /crypto|encrypt|quantum|cipher|elliptic|signature|\b(ed25519|x25519|p-256|ecc|rsa|aes|sha-?\d+|ml-?kem|ml-?dsa)\b|krypto|[sš]ifr|kvant/i;

// The uses as "components" of the watch, next to the packages and pins of sources.mjs.
export function cryptoUses(root) {
  return JSON.parse(read(root, 'firmware/crypto.json')).uses.map((u) => ({
    ...u, component: `crypto:${u.id}`, version: u.components.map((c) => c.name).join(' + '),
  }));
}

// ---- NIST's catalogue

export function timelineOf(catalogue, { name, record, value, use }) {
  const entry = catalogue.records?.find((r) => r.name === record);
  if (!entry || (value && !JSON.stringify(entry).includes(`"${value}"`))) throw new Error(`NIST's catalogue has no ${name} any more, or a new format`);
  const phases = entry.status
    .filter((s) => (!use || s.uses.includes(use)) && (!value || !s.parameters || Object.values(s.parameters).flat().includes(value)))
    .flatMap((s) => s.timeline);
  if (!phases.length) throw new Error(`NIST's catalogue has no status for ${name}, or a new format`);
  return phases;
}
const describe = (phases) => phases.map((p) => [p.status, p.from && `from ${p.from}`, p.until && `until ${p.until}`].filter(Boolean).join(' ')).join(', ');

// A use is reported when none of its components stays acceptable without an end date.
export function compareWithNist(uses, catalogue) {
  return uses.flatMap((u) => {
    const known = u.components.filter((c) => c.record).map((c) => ({ ...c, phases: timelineOf(catalogue, c) }));
    if (!known.length || known.some((c) => c.phases.every((p) => p.status === 'acceptable'))) return [];
    const status = known.map((c) => `${c.name}: ${describe(c.phases)}`).join('; ');
    return [{
      id: `NIST status of ${u.version}`, aliases: [], component: u.component, version: status, severity: 'high', fixed: [], published: '',
      title: `${u.name}: ${status}`, url: TIMELINES, details: `${status}\n\n${u.note}`,
    }];
  });
}

// ---- news

const decode = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&(nbsp|quot|apos|lt|gt|amp);/g, (_, e) => ({ nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', amp: '&' }[e]))
  .replace(/\s+/g, ' ').trim();

export function articles({ url, article }, page) {
  const found = new Map();
  const add = (href, title) => {
    const link = new URL(decode(href), url).href.replace(/[?#].*$/, '');
    if (article.test(link) && (found.get(link) ?? '').length < title.length + 1) found.set(link, title);
  };
  for (const m of page.matchAll(/<item\b[\s\S]*?<\/item>/gi)) add(/<link>([\s\S]*?)<\/link>/i.exec(m[0])?.[1] ?? '', decode(/<title>([\s\S]*?)<\/title>/i.exec(m[0])?.[1] ?? ''));
  for (const m of page.matchAll(/<a\b[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) add(m[1], decode(m[2]));
  // The address of an article repeats its title, so an empty or shortened link text does not matter.
  return [...found].map(([link, title]) => ({ url: link, title: title || link }));
}
export const isAboutCrypto = (a) => ABOUT_CRYPTO.test(`${a.title} ${a.url.split('/').slice(-2).join(' ').replace(/-/g, ' ')}`);

const body = (html) => decode((/<main\b[\s\S]*<\/main>/i.exec(html)?.[0] ?? html).replace(/<(script|style|nav|header|footer|svg|form)\b[\s\S]*?<\/\1>/gi, ' ')).slice(0, 6000);

export async function scanGuidance(root, { attempt, request, isKnown }) {
  const headers = { 'user-agent': 'holdline-security-watch (+https://holdline.cz)' };
  const get = (url) => request(url, { headers });
  const out = await attempt('NIST: status of algorithms', async () => compareWithNist(cryptoUses(root), await (await get(CATALOGUE)).json()));
  for (const source of NEWS) {
    out.push(...await attempt(`News: ${source.name}`, async () => {
      const all = articles(source, await (await get(source.url)).text());
      if (!all.length) throw new Error('no articles found, the page has changed');
      const list = [];
      for (const a of all.filter(isAboutCrypto)) {
        const item = { id: `${source.name}: ${a.title}`.slice(0, 160), aliases: [], component: 'guidance', version: a.url, severity: 'unknown', fixed: [], published: '', title: a.title, url: a.url, details: '' };
        if (!isKnown(item)) item.details = body(await (await get(a.url)).text());
        list.push(item);
      }
      return list;
    }));
  }
  return out;
}
