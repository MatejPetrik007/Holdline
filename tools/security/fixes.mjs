// Preparing a fix in a checkout of its own, and turning it into a patch that can be pushed.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { agent, changedFiles, loadFirmware, publishable, run, runChecks } from './agent.mjs';
import { cryptoUses } from './guidance.mjs';
import { inventory } from './sources.mjs';

const AUTHOR = { name: 'MatejPetrik007', email: '67949791+MatejPetrik007@users.noreply.github.com' };
export const gitIdentity = () => ({
  GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email, GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email,
});

const RESULT = {
  status: { type: 'string', enum: ['fixed', 'manual'], description: 'manual: a person has to do it; explain in manual_sk' },
  summary_sk: { type: 'string', description: 'One or two sentences: why the change is enough. Empty if nothing changed' },
  changes_sk: {
    type: 'array', description: 'What changes and how, for the owner who decides about the push. At most 8, the important ones first. Empty if nothing changed',
    items: {
      type: 'object', additionalProperties: false, required: ['where', 'before_sk', 'after_sk'],
      properties: {
        where: { type: 'string', description: 'File, and function if there is one' },
        before_sk: { type: 'string', description: 'What it did, in a few words' }, after_sk: { type: 'string', description: 'What it does now' },
      },
    },
  },
  manual_sk: { type: 'string', description: 'What the owner still has to do or test, for example on hardware. Empty if nothing' },
  notes_en: { type: 'string', description: 'English, for the pull request, if you changed cryptography or the protocol: what changes in the bytes, what the crisis centre and the apps must change, what it costs in airtime and memory. Otherwise empty' },
  commit_subject: { type: 'string', description: 'English, under 70 characters, in the style "Firmware: check the length of a KEYS part". Names the change, not the attack' },
};

const CRYPTO_TASK = `An authority no longer accepts an algorithm that this use rests on. Move Holdline to one that it accepts, then run run_checks and repair what fails.
- If the use has a "target", the owner has decided. Do exactly that.
- Otherwise take only finished standards that both NIST and the Czech NUKIB accept, and the libraries that are already here (mldsa-native and mlkem-native in the firmware, noble in the tools). Write no cryptography of your own.
- An approved algorithm next to the old one is enough: a hybrid holds as long as one of the two does.
- Never drop or weaken a check, and never accept both the old and the new form without a rule that ends the old one.
- Radio is slow: 231 bytes a packet and a limited duty cycle. Count packets and seconds for a typical alert, before and after, and keep an alert working when single packets are lost. Memory of the unit is short, too.
- Change everything that has to fit together: the core and its tests, firmware/protocol (README.md, holdline.proto, CRISIS-CENTRE.md for the software of the crisis centre, which is not here), firmware/SPEC.md, firmware/DECISIONS.md, tools/hl, the apps if they read these bytes, and firmware/crypto.json.
- Say in manual_sk in which order the crisis centre, relays and households have to be updated.
If no good solution exists, or the use belongs to somebody else's standard, change nothing and answer "manual" with a concrete proposal.`;
const FIX_TASK = `Fix this problem in the repository with the smallest change that really solves it, then run run_checks and repair what fails.
Prefer the lowest version that contains the fix. For a bug in our own code, add a test to firmware/household/core/test when the core is affected. Change nothing unrelated.
If it cannot be fixed by a change here, change nothing and answer "manual".`;

function inTree(root, work) {
  const tree = join(mkdtempSync(join(tmpdir(), 'holdline-fix-')), 'tree');
  run('git', ['worktree', 'add', '-q', '--detach', tree, 'HEAD'], { cwd: root });
  try {
    return work(tree);
  } finally {
    run('git', ['worktree', 'remove', '--force', tree], { cwd: root });
    rmSync(dirname(tree), { recursive: true, force: true });
  }
}

const shortName = (component) => component.replace(/^\w+:@?/, '').replace(/[^\w.-]+/g, '-').toLowerCase();
const headOf = (root) => run('git', ['rev-parse', 'HEAD'], { cwd: root }).trim();

function versionChanges(root, tree) {
  const versions = (dir) => {
    const map = new Map();
    for (const i of inventory(dir)) map.set(i.component, [...(map.get(i.component) ?? []), i.version]);
    return map;
  };
  const [before, after] = [versions(root), versions(tree)];
  return [...after].filter(([c, v]) => String(before.get(c)) !== String(v))
    .map(([c, v]) => ({ component: c, from: (before.get(c) ?? ['-']).join(', '), to: v.join(', ') }));
}

// Tests the change in `tree` and makes the commit. The agent's own word is not enough.
function seal(root, tree, item, fix) {
  const passed = runChecks(tree).ok; // may rebuild generated files, so look at the changes afterwards
  const files = changedFiles(tree);
  const versions = versionChanges(root, tree);
  const own = versions.find((v) => v.component === item.key);
  const subject = (own ? `Security: update ${shortName(own.component)} to ${own.to}` : fix.subject || 'Security fix').replace(/\s+/g, ' ').slice(0, 100);
  run('git', ['commit', '-qam', subject], { cwd: tree, env: gitIdentity() });
  return {
    ...fix, passed, files, versions, subject, base: headOf(root),
    size: run('git', ['show', '--shortstat', '--format='], { cwd: tree }).trim(),
    patch: run('git', ['format-patch', '-1', '--stdout', '--binary'], { cwd: tree }),
  };
}

const apply = (cwd, patch) => run('git', ['apply', '-'], { cwd, input: patch, stdio: ['pipe', 'pipe', 'pipe'] });
export const applies = (root, patch, ...flags) => {
  try { run('git', ['apply', '--check', ...flags, '-'], { cwd: root, input: patch, stdio: ['pipe', 'pipe', 'pipe'] }); return true; } catch { return false; }
};

// Puts earlier work into the checkout and says what of it is there. main may have changed since, so parts may not fit.
function carryOver(tree, patch) {
  try { run('git', ['apply', '--reject', '-'], { cwd: tree, input: patch, stdio: ['pipe', 'pipe', 'pipe'] }); } catch { /* the rest is in .rej files */ }
  const rejected = run('git', ['ls-files', '-o', '-z', '--', '*.rej', ':!build'], { cwd: tree }).split('\0').filter(Boolean).map((f) => {
    const text = readFileSync(join(tree, f), 'utf8');
    rmSync(join(tree, f));
    return text;
  });
  const files = changedFiles(tree);
  if (!files.length && !rejected.length) return '';
  return `
Work on this has begun on an earlier night. It is in these files already: ${files.join(', ') || '(none)'}. Read them and go on from there.
${rejected.length ? `These parts of it no longer fit on main. Bring them in by hand where they are still needed:\n<rejected>\n${rejected.join('\n').slice(0, 60_000)}\n</rejected>\n` : ''}`;
}

// Returns the fix, { error }, or { limit, unfinished } when the agent was cut off: the next night goes on from there.
export function prepareFix(root, item) {
  const name = `${item.kind === 'own' ? `holdline-${item.area}` : shortName(item.key)}-${item.code}${item.again ? `-${item.again + 1}` : ''}`;
  try {
    return inTree(root, (tree) => {
      loadFirmware(tree);
      const earlier = item.unfinished ? carryOver(tree, item.unfinished) : '';
      const use = cryptoUses(tree).find((u) => u.component === item.key);
      let r;
      try {
        r = agent({
          root: tree, write: true, deep: item.kind === 'crypto', result: RESULT,
          task: `${item.kind === 'crypto' ? CRYPTO_TASK : FIX_TASK}
${earlier}
<problem title=${JSON.stringify(item.title)}>
${JSON.stringify(item.findings, null, 1)}
</problem>${use ? `\n\n<use in="firmware/crypto.json">\n${JSON.stringify(use, null, 1)}\n</use>` : ''}`,
        });
      } catch (e) {
        if (!e.limit) throw e;
        return { limit: e.limit, unfinished: run('git', ['diff', '--binary', 'HEAD'], { cwd: tree }) };
      }
      const fix = { name, summary: r.summary_sk, changes: r.changes_sk, manual: r.manual_sk, notes: r.notes_en, subject: r.commit_subject };
      return changedFiles(tree).length ? seal(root, tree, item, fix) : { ...fix, files: [] };
    });
  } catch (e) {
    return { error: e.message.split('\n')[0] };
  }
}

// Is the fix in main already? A patch keeps its subject when it is applied with git am, a squashed one its content.
export const isMerged = (root, { fix, since }) =>
  run('git', ['log', `--since=${since}T00:00:00Z`, '--format=%s', 'HEAD'], { cwd: root }).split('\n').some((s) => s.replace(/ \(#\d+\)$/, '') === fix.subject)
  || applies(root, fix.patch, '--reverse');

// main has moved on: the same change on top of it, tested again. null if it no longer fits.
export function renewFix(root, item) {
  if (item.fix.base === headOf(root)) return item.fix;
  if (!applies(root, item.fix.patch)) return null;
  return inTree(root, (tree) => {
    apply(tree, item.fix.patch);
    const fix = seal(root, tree, item, item.fix);
    return fix.passed || !item.fix.passed ? fix : null;
  });
}

// Every patch was made from main alone. Can they be pushed together? One after the other, then the tests on the result.
export function tryTogether(root, items) {
  return inTree(root, (tree) => {
    const fits = [];
    const clash = [];
    for (const { fix } of items) {
      try {
        run('git', ['am', '-q', '-3', '-'], { cwd: tree, env: gitIdentity(), input: fix.patch, stdio: ['pipe', 'pipe', 'pipe'] });
        fits.push(fix.name);
      } catch {
        run('git', ['am', '--abort'], { cwd: tree });
        clash.push(fix.name);
      }
    }
    return { fits, clash, passed: fits.length < 2 || runChecks(tree).ok };
  });
}

// ---- public proposals

export const isPublic = ({ kind, fix }) => kind !== 'own' && Boolean(fix?.patch) && fix.passed && fix.files.every((f) => publishable(f, kind === 'crypto'));

// Which workflows build what a change touches.
export const workflowsFor = (files) => [
  ...(files.some((f) => /^(firmware|tools\/hl)/.test(f)) ? ['firmware.yml'] : []),
  ...(files.some((f) => /^(app\/|firmware\/(household\/core|protocol\/test-vectors)\/)/.test(f)) ? ['app-flutter.yml'] : []),
];

function pullRequestText({ key, kind, title, findings, fix: { versions, notes, files } }) {
  const [main, rest] = [true, false].map((is) => versions.filter((v) => (v.component === key) === is));
  return [
    kind === 'crypto' ? `Replaces cryptography that authorities no longer accept: ${title}.` : 'Fixes publicly known bugs in a pinned dependency:', '',
    ...findings.map((f) => `- ${f.ids}: ${f.url}`), '',
    ...(kind === 'crypto' && notes ? [notes.replace(/@/g, '(at)'), ''] : []),
    ...(versions.length ? ['| Component | From | To |', '|---|---|---|', ...[...main, ...rest.slice(0, 8)].map((v) => `| ${v.component} | ${v.from} | ${v.to} |`),
      ...(rest.length > 8 ? [`| and ${rest.length - 8} packages that come with it | | |`] : []), ''] : []),
    'An agent wrote this change. The tests of the unit core and the test vectors passed.',
    workflowsFor(files).length ? 'A test build of this branch runs in Actions. It is not signed, so no unit accepts it over Bluetooth. Try it on hardware before a release.' : '', '',
  ].join('\n');
}

// For the job that can push. Everything in `dir` becomes public.
export function writeProposal(dir, item) {
  const folder = join(dir, item.kind === 'crypto' ? 'crypto' : 'pins');
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${item.fix.name}.patch`), item.fix.patch);
  writeFileSync(join(folder, `${item.fix.name}.md`), pullRequestText(item));
}
