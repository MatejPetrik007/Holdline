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

const indent = (text) => String(text).trim().split('\n').map((l) => `   ${l}`).join('\n');

function fixLines(fix) {
  if (!fix) return [];
  const lines = [];
  if (fix.summary) lines.push('Oprava:', indent(fix.summary));
  if (fix.files?.length) lines.push(`Zmenené súbory: ${fix.files.join(', ')}`);
  if (fix.files?.length) lines.push(`Testy: ${fix.passed ? 'prešli' : 'NEPREŠLI, patch je len rozpracovaný'}`);
  if (fix.proposal) lines.push(`Pull request: ${fix.proposal}`, 'Testovací build sa spustí sám. Keď skončí, príde o ňom ďalší mail.');
  if (fix.attachment) lines.push(`Patch v prílohe: ${fix.attachment} (použiješ ho cez: git am ${fix.attachment})`);
  if (fix.manual) lines.push('Treba spraviť ručne:', indent(fix.manual));
  if (fix.later) lines.push('Opravu agent dokončí v ďalšom behu, dnes došiel limit predplatného alebo je opráv priveľa.');
  if (fix.error) lines.push(`Opravu sa nepodarilo pripraviť: ${fix.error}`);
  return lines;
}

// groups: [{ title, severity, findings: [{ ids, url, why, action, severity }], fix }]
export function compose({ kind, groups, unsure = [], cleared = [], problems = {}, runUrl }) {
  const total = groups.length + unsure.length;
  const top = [...groups, ...unsure].sort(bySeverity)[0];
  const out = [`Holdline: ${kind}, ${new Date().toLocaleDateString('sk-SK', { timeZone: 'Europe/Prague' })}`, ''];
  if (groups.length) out.push('TREBA ZMENIŤ', '');
  groups.forEach((g, i) => {
    out.push(`${i + 1}. ${g.title} (závažnosť: ${severityName(g.severity)})`);
    for (const f of g.findings) {
      out.push('', indent([f.ids, f.url].filter(Boolean).join('  ')), indent(f.why));
      if (f.action) out.push(indent(`Čo s tým: ${f.action}`));
    }
    const fix = fixLines(g.fix);
    if (fix.length) out.push('', indent(fix.join('\n')));
    out.push('');
  });
  if (unsure.length) {
    out.push('TREBA POSÚDIŤ ČLOVEKOM', '');
    for (const f of unsure) out.push(`- ${f.ids} (závažnosť: ${severityName(f.severity)})  ${f.url ?? ''}`, indent(f.why), '');
  }
  if (cleared.length) out.push(`Posúdené a Holdline sa netýka (${cleared.length}): ${cleared.join(', ')}`, '');
  const broken = Object.entries(problems);
  if (broken.length) out.push('Tieto zdroje sa dnes nedali skontrolovať:', ...broken.map(([k, v]) => `- ${k}: ${v}`), '');
  if (runUrl) out.push(`Beh: ${runUrl}`);
  return { subject: `[Holdline] ${kind}: ${total}, najvyššia závažnosť ${severityName(top?.severity)}`, text: out.join('\n') };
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
