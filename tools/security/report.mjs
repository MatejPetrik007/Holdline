// The security report: text in Slovak, sent by SMTP with the patches attached.
// curl sends it, because every GitHub runner has curl and a mail library would be one more dependency to watch.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const TO = 'bezpecnost@holdline.cz';
const SEVERITY = { critical: 'kritická', high: 'vysoká', medium: 'stredná', moderate: 'stredná', low: 'nízka' };
const RANK = ['critical', 'high', 'medium', 'moderate', 'low'];
export const severityName = (s) => SEVERITY[s] ?? 'neurčená';
export const bySeverity = (a, b) => (RANK.indexOf(a.severity) + 1 || 9) - (RANK.indexOf(b.severity) + 1 || 9);

const indent = (text, by = 3) => String(text).trim().split('\n').map((l) => ' '.repeat(by) + l).join('\n');
const shortDay = (d) => new Date(d).toLocaleDateString('sk-SK', { timeZone: 'Europe/Prague', day: 'numeric', month: 'numeric' });
export const count = (n, one, few, many) => `${n} ${n === 1 ? one : n > 1 && n < 5 ? few : many}`;

const AREA = { protocol: 'jadro jednotky (protokol, podpisy, kľúče)', module: 'napojenie na Meshtastic a zostavenie firmvéru', tools: 'nástroje a GitHub Actions', site: 'web' };
const BUILD = { 'firmware.yml': 'Testovací firmvér', 'app-flutter.yml': 'Testovacia appka' };
const buildState = (b) => (b.conclusion === 'success' ? 'hotovo' : b.status === 'completed' ? 'ZLYHALO' : b.status ? 'ešte beží' : 'nespustilo sa');
export const isReady = (item) => Boolean(item.fix?.patch && item.fix.passed);

function itemText(item, number) {
  const { fix } = item;
  const out = [`${number}. ${item.title} (závažnosť: ${severityName(item.severity)}, kód: ${item.code})`, '', '   Prečo:'];
  for (const f of item.findings) {
    out.push(indent([f.ids, f.url].filter(Boolean).join('  ')), indent(f.why));
    if (f.action && !fix?.patch) out.push(indent(`Čo s tým: ${f.action}`));
  }
  if (fix?.patch) {
    const main = fix.versions.filter((v) => v.component === item.key);
    const shown = main.length ? main : fix.versions.slice(0, 5);
    const more = fix.versions.length - shown.length;
    out.push('', '   Čo sa mení:', ...fix.changes.map((c) => indent(`- ${c.where}: ${c.before_sk} -> ${c.after_sk}`)),
      ...shown.map((v) => `   - verzia ${v.component.replace(/^\w+:/, '')}: ${v.from} -> ${v.to}`),
      ...(more ? [`   - a ${count(more, 'ďalší balík', 'ďalšie balíky', 'ďalších balíkov')} k tomu`] : []));
    if (fix.summary) out.push(indent(fix.summary));
    out.push(`   Súbory: ${fix.files.join(', ')}`, `   Testy: ${fix.passed ? 'prešli' : 'NEPREŠLI, patch je len rozpracovaný'}`);
    for (const b of item.builds ?? []) out.push(`   ${BUILD[b.workflow]}: ${buildState(b)}${b.url ? `  ${b.url}` : ''}`);
    out.push('', item.published ? `   NA PUSH: zlúč pull request ${item.published}` : `   ${fix.passed ? 'NA PUSH: p' : 'P'}atch v prílohe ${fix.name}.patch`);
    if (item.replaces) out.push(`   Nahrádza starší pull request, ten zavri: ${item.replaces}`);
  } else if (fix?.summary) out.push('', indent(fix.summary));
  if (fix?.manual) out.push('', '   Ostáva na tebe:', indent(fix.manual));
  if (fix?.error) out.push('', `   Opravu sa nepodarilo pripraviť: ${fix.error}`);
  if (!fix) out.push('', `   Oprava ešte nie je hotová, agent na nej pokračuje ďalšiu noc${item.tries ? ` (doteraz ${count(item.tries, 'pokus', 'pokusy', 'pokusov')})` : ''}.`);
  return [...out, ''];
}

// How to push the patches. They fix bugs of our own that are not public yet.
function pushText(items, together) {
  const patches = items.filter((i) => isReady(i) && !i.published);
  if (!patches.length) return [];
  const clash = patches.filter((i) => together?.clash.includes(i.fix.name));
  const fits = patches.filter((i) => !clash.includes(i));
  const oneByOne = together && !together.passed;
  const out = ['Patche z prílohy pushneš takto, v priečinku repa:', '', '   git switch main && git pull', ...(oneByOne ? fits.map((i) => `   git am -3 ${i.fix.name}.patch`) : [`   git am -3 ${fits.map((i) => `${i.fix.name}.patch`).join(' ')}`]), '   git push', ''];
  if (oneByOne) out.push('Každý z nich sám testami prešiel, všetky naraz nie. Pushuj ich preto po jednom a počkaj vždy na testy.', '');
  if (clash.length) out.push(`S ostatnými sa bije: ${clash.map((i) => `${i.fix.name}.patch`).join(', ')}. Nechaj ho tak, po pushnutí ostatných ho agent cez noc prerobí.`, '');
  if (items.some((i) => isReady(i) && i.published)) out.push('Ak sa po nich niektorý pull request nebude dať zlúčiť, nechaj ho tak. Agent ho cez noc prerobí a otvorí nový.', '');
  if (patches.some((i) => i.kind === 'own')) out.push('Chyby vo vlastnom kóde nie sú verejné, repozitár áno. Po pushnutí ich uvidí každý, tak hneď potom vydaj aj firmvér alebo appku.', '');
  return out;
}

const questionText = (q) => [`- ${q.title} (závažnosť: ${severityName(q.severity)})`, indent(`${q.why}\n${q.url}`), ''];
const heading = (text) => [text.toUpperCase(), '-'.repeat(text.length), ''];
const RELEASE = 'Testovacie buildy nie sú podpísané, jednotky ich cez Bluetooth neprijmú. Vydanie: zlúčiť, vyskúšať na doske, dať tag a podpísať na počítači s kľúčmi.';

// state: see state.mjs; items: what has to change; questions: judged, but only a person can decide
export function weeklyMail({ state, items, questions, runUrl }) {
  const ready = items.filter(isReady);
  const open = items.filter((i) => !isReady(i));
  const old = open.filter((i) => i.told === 'fix'); // nothing new since the last report
  const fresh = open.filter((i) => !old.includes(i));
  const yours = open.length + questions.length;
  const summary = [ready.length && `${count(ready.length, 'oprava', 'opravy', 'opráv')} na push`, yours && `${count(yours, 'vec', 'veci', 'vecí')} bez hotovej opravy`].filter(Boolean).join(', ') || 'netreba nič meniť';
  const trouble = [...Object.values(state.notes), ...Object.entries(state.broken).map(([k, { days, error }]) => `${k}: nedostupné ${count(days, 'deň', 'dni', 'dní')} (${error})`)];
  const out = [`Holdline, týždenný report ${new Date().toLocaleDateString('sk-SK', { timeZone: 'Europe/Prague' })}`, '', `Spolu: ${summary}.`, ...(trouble.length ? ['Kontrola nebola úplná, čo chýba, je na konci.'] : []), ''];
  let n = 0;

  if (ready.length) out.push(...heading('Pripravené na push'), ...ready.flatMap((i) => itemText(i, ++n)), ...pushText(items, state.together));
  if (ready.some((i) => i.builds?.length)) out.push(RELEASE, '');
  if (yours) {
    out.push(...heading('Treba riešiť, oprava nie je hotová'), ...fresh.flatMap((i) => itemText(i, ++n)), ...questions.flatMap(questionText));
    if (old.length) out.push('Ostáva z minulých reportov:', ...old.map((i) => `- ${i.title} (závažnosť: ${severityName(i.severity)}, kód: ${i.code}, od ${shortDay(i.since)})`), '');
  }
  if (items.length) out.push('Ak niečo z toho nechceš: GitHub, Actions, Security watch, Run workflow, mode "drop" a kód z reportu.', '');

  out.push(...heading('Čo sa zmenilo vonku'));
  const advice = state.news.filter((e) => /^(guidance$|crypto:)/.test(e.component));
  const bugs = state.news.filter((e) => !advice.includes(e));
  const clear = bugs.filter((e) => e.verdict === 'not_affected');
  for (const v of state.releases) out.push(`- ${v.repo}: máme ${v.ours}, vyšla ${v.tag}${v.prerelease ? ' (predbežná)' : ''}, ${shortDay(v.published)}  ${v.url}`);
  for (const e of advice) out.push(`- ${e.title}${e.verdict === 'affected' ? ' (týka sa nás, pozri vyššie)' : ''}`, indent(`${e.why}\n${e.url}`, 2));
  out.push(`- Chyby v databázach: posúdených ${bugs.length}, týka sa nás ${bugs.filter((e) => e.verdict === 'affected').length}, netýka ${clear.length}.`);
  if (clear.length) out.push(indent(clear.slice(0, 40).map((e) => e.id).join(', ') + (clear.length > 40 ? ` a ďalších ${clear.length - 40}` : ''), 2));
  if (state.backlog) out.push(`- Na posúdenie ešte čaká ${state.backlog}, agent ich berie po 30 za noc.`);
  out.push('');

  out.push(...heading('Čo sa zmenilo v repe'));
  if (!state.repo) out.push('Prehľad sa tento týždeň nepodarilo urobiť.', '');
  else if (!state.repo.commits) out.push('Nič.', '');
  else {
    out.push(`${count(state.repo.commits, 'commit', 'commity', 'commitov')}: ${state.repo.compare}`, '');
    for (const c of state.repo.changes) out.push(`- ${c.what_sk}`, ...(c.effect_sk ? [indent(c.effect_sk, 2)] : []), ...(c.watch_sk ? [indent(`Pozor: ${c.watch_sk}`, 2)] : []));
    if (!state.repo.changes.length) out.push('Opis zmien chýba, agent ho nedokončil.');
    out.push('');
  }
  if (state.reviewed) out.push(`Kontrola vlastného kódu: tento týždeň ${AREA[state.reviewed.area] ?? state.reviewed.area}.`, '');
  if (state.done.length) out.push(...heading('Vybavené'), ...state.done.map((d) => `- ${d.title}: ${d.how}${d.url ? `  ${d.url}` : ''}`), '');
  if (trouble.length) out.push(...heading('Čo sa nepodarilo'), ...trouble.map((t) => `- ${t}`), '');
  if (runUrl) out.push(`Beh: ${runUrl}`, '');
  return { subject: `[Holdline] týždenný report: ${summary}${trouble.length ? ' (kontrola nebola úplná)' : ''}`, text: out.join('\n') };
}

export function urgentMail({ items, questions, runUrl }) {
  const top = [...items, ...questions].sort(bySeverity)[0];
  return {
    subject: `[Holdline] nepočká do pondelka: ${items.length + questions.length}, najvyššia závažnosť ${severityName(top.severity)}`,
    text: [
      ...items.flatMap((i, n) => itemText(i, n + 1)), ...pushText(items), ...(items.some((i) => i.builds?.length) ? [RELEASE, ''] : []),
      ...(questions.length ? ['Toto musí posúdiť človek:', '', ...questions.flatMap(questionText)] : []),
      'Ostatné príde v pondelkovom reporte.', ...(runUrl ? [`Beh: ${runUrl}`] : []), '',
    ].join('\n'),
  };
}

const base64 = (data) => Buffer.from(data).toString('base64').replace(/.{76}/g, '$&\r\n');
const header = (s) => `=?UTF-8?B?${Buffer.from(s.replace(/[\r\n]+/g, ' ')).toString('base64')}?=`;

export function mime({ from, to = TO, subject, text, attachments = [] }) {
  const boundary = `holdline-${randomUUID()}`;
  const part = (type, data, extra = '') => `--${boundary}\r\nContent-Type: ${type}; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n${extra}\r\n${base64(data)}\r\n`;
  return [
    `From: Holdline Security Watch <${from}>`, `To: <${to}>`, `Subject: ${header(subject)}`,
    `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`, `Message-ID: <${randomUUID()}@holdline.cz>`,
    'MIME-Version: 1.0', `Content-Type: multipart/mixed; boundary="${boundary}"`, '', '',
  ].join('\r\n')
    + part('text/plain', text)
    + attachments.map((a) => part('text/x-patch', a.data, `Content-Disposition: attachment; filename="${a.name}"\r\n`)).join('')
    + `--${boundary}--\r\n`;
}

// `safe` marks errors whose text may appear in a public log.
export const safe = (message) => Object.assign(new Error(message), { safe: true });

export function requireMail(env = process.env) {
  const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'].filter((k) => !env[k]);
  if (missing.length) throw safe(`Reports cannot be sent: secret ${missing.join(', ')} is not set`);
}

export function send(message, env = process.env) {
  requireMail(env);
  const port = env.SMTP_PORT || '465';
  const from = env.SMTP_FROM || (env.SMTP_USER.includes('@') ? env.SMTP_USER : TO);
  const dir = mkdtempSync(join(tmpdir(), 'holdline-mail-'));
  try {
    writeFileSync(join(dir, 'mail.eml'), mime({ from, ...message }), { mode: 0o600 });
    const quote = (s) => `"${s.replace(/[\\"]/g, '\\$&')}"`;
    const config = [ // through stdin, so that the password is in no command line and no file
      `url = ${quote(`${port === '465' ? 'smtps' : 'smtp'}://${env.SMTP_HOST}:${port}`)}`, `user = ${quote(`${env.SMTP_USER}:${env.SMTP_PASSWORD}`)}`,
      `mail-from = ${quote(from)}`, `mail-rcpt = ${quote(TO)}`, `upload-file = ${quote(join(dir, 'mail.eml'))}`, 'ssl-reqd', 'silent', 'show-error', 'max-time = 120',
    ].join('\n');
    execFileSync('curl', ['--config', '-'], { input: config, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (e) {
    throw safe(`Sending the report failed: ${String(e.stderr ?? e.message).trim()}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
