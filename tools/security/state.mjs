// What the watch remembers between its runs: everything judged so far, the open items with their fixes, and what
// the next Monday report has to tell. Kept in the Actions cache, which others can read, so it is encrypted.
// The key comes from the Claude token because that is long and random. A mail password could be guessed from the file.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const FILE = process.env.STATE_FILE || 'build/security-state';
const key = () => createHash('sha512').update(`holdline-security-state ${process.env.CLAUDE_CODE_OAUTH_TOKEN || ''}`).digest().subarray(0, 32);

const empty = () => ({
  handled: {}, // entries of the databases that were judged
  backlog: 0, // entries that wait for it
  broken: {}, // source -> { days, error }
  releases: [], // versions of the pinned projects that are newer than ours
  findings: [], // bugs in our own code that were reported before, real or not
  unconfirmed: null, // findings that no second agent has checked yet: { area, findings }
  area: 0, // the next part of our own code to review
  items: [], // what has to change: { code, key, kind: known | crypto | own, title, severity, findings, since, fix, ... }
  together: null, // do the patches for our own code fit on top of each other?
  notes: {}, // what did not work, by step
  weekly: null, // day of the last Monday report
  head: null, // the last commit whose changes it described
  // since then:
  news: [], done: [], reviewed: null, repo: null,
});

export function loadState() {
  if (!existsSync(FILE)) return empty();
  try {
    const data = readFileSync(FILE);
    const d = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12)).setAuthTag(data.subarray(12, 28));
    return { ...empty(), ...JSON.parse(Buffer.concat([d.update(data.subarray(28)), d.final()])) };
  } catch {
    console.log('The saved state cannot be read (new Claude token?). Starting again.');
    return empty();
  }
}

export function saveState(state) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(state)), c.final()]);
  mkdirSync(dirname(FILE), { recursive: true });
  writeFileSync(FILE, Buffer.concat([iv, c.getAuthTag(), data]));
  output('saved', 'true');
}

export function output(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

export const day = (date = new Date()) => date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Prague' }); // 2027-01-04

// The report is due when a Monday has come since the last one. GitHub sometimes drops a scheduled run, and then the
// next night makes up for it.
export function weeklyDue({ weekly }, now = new Date()) {
  const monday = new Date(day(now));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  const last = monday.toISOString().slice(0, 10);
  return weekly ? weekly < last : day(now) === last;
}
