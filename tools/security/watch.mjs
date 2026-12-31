#!/usr/bin/env node
// Security watch, run by .github/workflows/security-watch.yml.
//
//   node tools/security/watch.mjs scan        print what the databases list for our versions; no keys, no e-mail
//   node tools/security/watch.mjs known       new known bugs and new advice on cryptography: judge them, prepare fixes, send a report
//   node tools/security/watch.mjs review      search one part of our own code for new bugs, prepare fixes, send a report
//   node tools/security/watch.mjs mail-test   send a test e-mail
//   node tools/security/watch.mjs publish <dir>   open pull requests from the proposals that "known" wrote, start test builds
//   node tools/security/watch.mjs built       wait for those builds ($BUILDS) and send their result
//
// The repository is public, and so is every log line and artifact of its workflows. Hence:
// - Two kinds of fixes become a pull request: one that changes nothing but pinned versions, and one that replaces an
//   algorithm because an authority said so in public. The text names what is public anyway.
// - Everything else, and every judgement about what it means for Holdline, goes into the e-mail and nowhere else.
// - "review" prints nothing about its result.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agent, changedFiles, loadFirmware, publishable, run, runChecks } from './agent.mjs';
import { cryptoUses } from './guidance.mjs';
import { bySeverity, compose, requireMail, safe, send } from './report.mjs';
import { inventory, scan } from './sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = process.env.GITHUB_REPOSITORY || 'MatejPetrik007/Holdline';
const RUN_URL = process.env.GITHUB_RUN_ID && `https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`;
const PROPOSALS = process.env.PROPOSALS_DIR || join(root, 'build', 'proposals');
const STATE = process.env.STATE_FILE || join(root, 'build', 'security-state');
const AUTHOR = { name: 'MatejPetrik007', email: '67949791+MatejPetrik007@users.noreply.github.com' };
const MAX_PER_RUN = 30; // the rest waits for the next day
const MAX_FIXES = 5;
const MAX_TRIES = 4; // runs in which a fix may meet the usage limit before a person has to do it
const BROKEN_DAYS = 3; // a database may be down for a day or two before the run counts as failed, and then every two weeks

const AREAS = {
  protocol: 'the unit engine in firmware/household/core: parsing, reassembly, trust, signatures, key exchange, relay limits, questions, updates',
  module: 'the Meshtastic integration: firmware/household/module, patches, platformio, variants, and the scripts that build it',
  tools: 'tools/ (signing, the Q&A channel, page generation) and .github/workflows: secrets, permissions, injection, the release path',
  site: 'site/: the signature verifier, rendering of channel and form data, links, the question form',
};

// ---- state: what was already reported. Kept in the Actions cache, which others can read, so it is encrypted.
// The key comes from the Claude token because that is long and random. A mail password could be guessed from the file.
// Without a token there is no review, and the state of "known" lists public ids only.

const stateKey = () => createHash('sha256').update(`holdline-security-state ${process.env.CLAUDE_CODE_OAUTH_TOKEN || ''}`).digest();

function loadState() {
  const empty = { handled: {}, broken: {}, findings: [], waiting: [] };
  if (!existsSync(STATE)) return empty;
  try {
    const data = readFileSync(STATE);
    const d = createDecipheriv('aes-256-gcm', stateKey(), data.subarray(0, 12)).setAuthTag(data.subarray(12, 28));
    return { ...empty, ...JSON.parse(Buffer.concat([d.update(data.subarray(28)), d.final()])) };
  } catch {
    console.log('The saved state cannot be read (new Claude token?). Starting again.');
    return empty;
  }
}

function saveState(state) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', stateKey(), iv);
  const data = Buffer.concat([c.update(JSON.stringify(state)), c.final()]);
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, Buffer.concat([iv, c.getAuthTag(), data]));
  output('saved', 'true');
}

function output(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

// A new version of ours, or a new fixed version, makes an old bug worth another look.
const stateId = (c) => [c.id, c.component, c.version, c.fixed.join(',')].join('|');

// ---- preparing a fix

const FIX_RESULT = {
  status: { type: 'string', enum: ['fixed', 'manual'], description: 'manual: a person has to do it; explain in manual_sk' },
  summary_sk: { type: 'string', description: 'What you changed and why it is enough. Empty if nothing' },
  manual_sk: { type: 'string', description: 'What the owner still has to do or test, for example on hardware. Empty if nothing' },
  notes_en: { type: 'string', description: 'English, for the pull request, if you changed cryptography or the protocol: what changes in the bytes, what the crisis centre and the apps must change, what it costs in airtime and memory. Otherwise empty' },
  commit_subject: { type: 'string', description: 'English, under 70 characters, in the style "Firmware: check the length of a KEYS part". Names the change, not the attack' },
};

const CRYPTO_TASK = `An authority no longer accepts an algorithm that this use rests on. Move Holdline to one that it accepts, then run run_checks and repair what fails.
- Take only finished standards and the libraries that are already here (mldsa-native and mlkem-native in the firmware, noble in the tools). Write no cryptography of your own.
- An approved algorithm next to the old one is enough: a hybrid holds as long as one of the two does.
- Never drop or weaken a check, and never accept both the old and the new form without a rule that ends the old one.
- Radio is slow: 231 bytes a packet and a limited duty cycle. Count packets and seconds for a typical alert, before and after, and keep an alert working when single packets are lost. Memory of the unit is short, too.
- Change everything that has to fit together: the core and its tests, firmware/protocol (README.md, holdline.proto, CRISIS-CENTRE.md for the software of the crisis centre, which is not here), firmware/SPEC.md, firmware/DECISIONS.md, tools/hl, the apps if they read these bytes, and firmware/crypto.json.
- Say in manual_sk in which order the crisis centre, relays and households have to be updated.
If no good solution exists, or the use belongs to somebody else's standard, change nothing and answer "manual" with a concrete proposal.`;
const FIX_TASK = `Fix this problem in the repository with the smallest change that really solves it, then run run_checks and repair what fails.
Prefer the lowest version that contains the fix. For a bug in our own code, add a test to firmware/household/core/test when the core is affected. Change nothing unrelated.
If it cannot be fixed by a change here, change nothing and answer "manual".`;

function prepareFix({ title, findings, name, subject, crypto = false }) {
  const tree = join(mkdtempSync(join(tmpdir(), 'holdline-fix-')), 'tree');
  run('git', ['worktree', 'add', '-q', '--detach', tree, 'HEAD'], { cwd: root });
  try {
    loadFirmware(tree);
    const r = agent({
      root: tree, write: true, deep: crypto, result: FIX_RESULT,
      task: `${crypto ? CRYPTO_TASK : FIX_TASK}

<problem title=${JSON.stringify(title)}>
${JSON.stringify(findings, null, 1)}
</problem>`,
    });
    const files = changedFiles(tree);
    const fix = { summary: r.summary_sk, manual: r.manual_sk, notes: r.notes_en, files };
    if (!files.length) return fix;
    fix.passed = runChecks(tree).ok; // the agent's own word is not enough
    fix.files = changedFiles(tree); // the checks may have rebuilt the vendor bundle
    fix.versions = versionChanges(tree);
    fix.subject = (subject?.(fix.versions) || r.commit_subject || 'Security fix').replace(/\s+/g, ' ').slice(0, 100);
    run('git', ['commit', '-qam', fix.subject], { cwd: tree, env: gitIdentity() });
    fix.patch = run('git', ['format-patch', '-1', '--stdout', '--binary'], { cwd: tree });
    fix.attachment = `${name}.patch`;
    return fix;
  } catch (e) {
    return { error: e.message.split('\n')[0], limit: e.limit };
  } finally {
    run('git', ['worktree', 'remove', '--force', tree], { cwd: root });
    rmSync(dirname(tree), { recursive: true, force: true });
  }
}

const gitIdentity = () => ({
  GIT_AUTHOR_NAME: AUTHOR.name, GIT_AUTHOR_EMAIL: AUTHOR.email, GIT_COMMITTER_NAME: AUTHOR.name, GIT_COMMITTER_EMAIL: AUTHOR.email,
});

function versionChanges(tree) {
  const versions = (dir) => {
    const map = new Map();
    for (const i of inventory(dir)) map.set(i.component, [...(map.get(i.component) ?? []), i.version]);
    return map;
  };
  const [before, after] = [versions(root), versions(tree)];
  return [...after].filter(([c, v]) => String(before.get(c)) !== String(v))
    .map(([c, v]) => ({ component: c, from: (before.get(c) ?? ['-']).join(', '), to: v.join(', ') }));
}

// ---- known bugs

const VERDICTS = {
  verdicts: {
    type: 'array',
    items: {
      type: 'object', additionalProperties: false, required: ['ref', 'verdict', 'severity', 'why_sk', 'action_sk', 'component'],
      properties: {
        ref: { type: 'string', description: 'The ref as given, e.g. B7' },
        verdict: { type: 'string', enum: ['affected', 'not_affected', 'needs_human'] },
        severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'], description: 'For Holdline as it uses the component, not the published score' },
        why_sk: { type: 'string', description: 'One to three sentences: how it touches Holdline, or why not' },
        action_sk: { type: 'string', description: 'What to change. Empty if nothing' },
        component: { type: 'string', description: 'The pinned component whose new version would fix it, or the crypto: use that has to change (both from the lists), or "none"' },
      },
    },
  },
};

function triage(candidates, items) {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) {
    return candidates.map((c) => ({
      ref: c.ref, verdict: 'needs_human', severity: c.severity, component: c.component, action_sk: '',
      why_sk: `${c.title}\nBez posúdenia: chýba secret CLAUDE_CODE_OAUTH_TOKEN.`,
    }));
  }
  if (candidates.some((c) => !/^(npm|pypi|action|pub|maven|crypto):|^guidance$/.test(c.component))) {
    loadFirmware(root);
  }
  const { verdicts } = agent({
    root, result: VERDICTS,
    task: `Public databases list these bugs for components that Holdline uses or may use. Decide for each one whether Holdline is affected.
"affected": the version in use has the bug and Holdline ships, builds with or runs that code. A bug in a build tool counts when an attacker could reach it in our workflows.
"not_affected": wrong version, wrong product or chip, or a feature that is not compiled in or not used. Check that in the code.
"needs_human": it cannot be decided from the repository, for example a silicon bug that depends on eFuses.
Entries with the component "hardware" come from a keyword search. Most are about other products.
Entries with the component "guidance" are news of an authority, and "crypto:" entries are statuses from NIST. Holdline is "affected" when they reject or end an algorithm and nothing accepted stands next to it in the same use. A hybrid holds as long as one of its parts is accepted. Name the use in "component"; several entries about the same use get the same one. General advice that asks nothing of Holdline is "not_affected".
Give one verdict for every ref.

<pinned_components>
${items.filter((i) => !i.components).map((i) => `${i.component} ${i.version}`).join('\n')}
</pinned_components>

<cryptography>
${JSON.stringify(items.filter((i) => i.components), null, 1)}
</cryptography>

<bugs>
${JSON.stringify(candidates, null, 1)}
</bugs>`,
  });
  return verdicts;
}

const shortName = (component) => component.replace(/^\w+:@?/, '').replace(/[^\w.-]+/g, '-').toLowerCase();

function pullRequestText(g, crypto) {
  const { versions, notes, files } = g.fix;
  const [main, rest] = [true, false].map((is) => versions.filter((v) => (v.component === g.key) === is));
  return [
    crypto ? `Replaces cryptography that authorities no longer accept: ${g.title}.` : 'Fixes publicly known bugs in a pinned dependency:', '',
    ...g.findings.map((f) => `- ${f.ids}: ${f.url}`), '',
    ...(crypto && notes ? [notes.replace(/@/g, '(at)'), ''] : []),
    ...(versions.length ? ['| Component | From | To |', '|---|---|---|', ...[...main, ...rest.slice(0, 8)].map((v) => `| ${v.component} | ${v.from} | ${v.to} |`),
      ...(rest.length > 8 ? [`| and ${rest.length - 8} packages that come with it | | |`] : []), ''] : []),
    'An agent wrote this change. The tests of the unit core and the test vectors passed.',
    workflowsFor(files).length ? 'A test build of this branch runs in Actions. It is not signed, so no unit accepts it over Bluetooth. Try it on hardware before a release.' : '', '',
  ].join('\n');
}

// Which workflows build what a change touches.
const workflowsFor = (files) => [
  ...(files.some((f) => /^(firmware|tools\/hl)/.test(f)) ? ['firmware.yml'] : []),
  ...(files.some((f) => /^(app\/|firmware\/(household\/core|protocol\/test-vectors)\/)/.test(f)) ? ['app-flutter.yml'] : []),
];

async function known() {
  requireMail();
  const state = loadState();
  const { items: pinned, candidates, problems } = await scan(root, { isKnown: (c) => stateId(c) in state.handled });
  const items = [...pinned, ...cryptoUses(root)];
  const waiting = candidates.filter((c) => !state.handled[stateId(c)]);
  const fresh = waiting.slice(0, MAX_PER_RUN).map((c, i) => ({ ref: `B${i + 1}`, ...c }));
  console.log(`${items.length} components, ${candidates.length} entries, ${waiting.length} not judged yet, ${fresh.length} now`);

  const byRef = new Map(fresh.map((c) => [c.ref, c]));
  const verdicts = fresh.length ? triage(fresh, items).filter((v) => byRef.has(v.ref)) : [];
  const finding = (v) => {
    const c = byRef.get(v.ref);
    return { ids: [c.id, ...c.aliases].join(', '), url: c.url, why: v.why_sk, action: v.action_sk, severity: v.severity, fixed_in: c.fixed, details: c.details };
  };

  // One fix per component: a single update often solves several bugs.
  const groups = new Map();
  for (const v of verdicts.filter((x) => x.verdict === 'affected')) {
    const item = items.find((i) => i.component === v.component);
    const key = item ? v.component : byRef.get(v.ref).id;
    if (!groups.has(key)) groups.set(key, { key, title: item ? `${item.name}${item.components ? `: ${item.version}` : ` ${item.version}`}` : byRef.get(v.ref).title, findings: [] });
    groups.get(key).findings.push(finding(v));
  }
  const list = [...groups.values()];
  for (const g of list) g.severity = g.findings.sort(bySeverity)[0].severity;
  // Fixes left over from earlier runs come first. Their report was sent already, so they are reported again only when done.
  const queue = [...state.waiting, ...list.sort(bySeverity)];
  state.waiting = [];

  const attachments = [];
  let proposals = 0;
  for (const [i, g] of queue.entries()) {
    const crypto = g.key.startsWith('crypto:');
    const ids = [...new Set(g.findings.map((f) => f.ids.split(', ')[0]))];
    const name = `${shortName(g.key)}-${createHash('sha256').update(ids.join()).digest('hex').slice(0, 6)}`;
    g.silent = Boolean(g.fix?.later); // reported before, without its fix
    if (i >= MAX_FIXES) {
      g.fix = { later: true };
      state.waiting.push(g);
      continue;
    }
    g.fix = prepareFix({
      title: g.title, findings: g.findings, name, crypto,
      subject: (all) => {
        const v = all.find((x) => x.component === g.key);
        return v && `Security: update ${shortName(v.component)} to ${v.to}`;
      },
    });
    if (g.fix.limit && (g.tries = (g.tries ?? 0) + 1) < MAX_TRIES) {
      g.fix = { later: true };
      state.waiting.push(g);
      continue;
    }
    g.silent = false;
    if (!g.fix.patch) continue;
    attachments.push({ name: g.fix.attachment, data: g.fix.patch });
    if (g.fix.passed && g.fix.files.every((f) => publishable(f, crypto))) {
      const branch = `security/${name}`;
      const dir = join(PROPOSALS, crypto ? 'crypto' : 'pins');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `${name}.patch`), g.fix.patch);
      writeFileSync(join(dir, `${name}.md`), pullRequestText(g, crypto));
      g.fix.proposal = `https://github.com/${REPO}/compare/main...${branch}?expand=1`;
      proposals++;
    }
  }
  const report = queue.filter((g) => !g.silent);

  // A database that fails for days must be noticed; one bad day is normal.
  state.broken = Object.fromEntries(Object.keys(problems).map((k) => [k, (state.broken[k] ?? 0) + 1]));
  const unsure = verdicts.filter((v) => v.verdict === 'needs_human').map(finding).sort(bySeverity);
  if (report.length || unsure.length) {
    send({
      ...compose({ kind: 'známe chyby a šifrovanie', groups: report, unsure, cleared: verdicts.filter((v) => v.verdict === 'not_affected').map((v) => byRef.get(v.ref).id), problems, runUrl: RUN_URL }),
      attachments,
    });
    console.log('Report sent.');
  } else console.log('Nothing to change, no report.');

  for (const v of verdicts) state.handled[stateId(byRef.get(v.ref))] = new Date().toISOString().slice(0, 10);
  saveState(state);
  if (proposals) output('proposals', 'true');
  const long = Object.entries(state.broken).filter(([, days]) => days % 14 === BROKEN_DAYS);
  if (long.length) throw new Error(`No data for ${BROKEN_DAYS} days or more: ${long.map(([k]) => `${k} (${problems[k]})`).join(', ')}`);
}

// ---- our own code

const FINDINGS = {
  findings: {
    type: 'array', description: 'At most 5, worst first. An empty list is a good answer',
    items: {
      type: 'object', additionalProperties: false, required: ['title_sk', 'file', 'line', 'severity', 'scenario_sk'],
      properties: {
        title_sk: { type: 'string' }, file: { type: 'string' }, line: { type: 'integer' },
        severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        scenario_sk: { type: 'string', description: 'Who the attacker is, what they do, what they gain, and which lines allow it' },
      },
    },
  },
};
const CONFIRMED = {
  results: {
    type: 'array',
    items: {
      type: 'object', additionalProperties: false, required: ['index', 'real', 'severity', 'reason_sk'],
      properties: {
        index: { type: 'integer' }, real: { type: 'boolean' }, severity: { type: 'string', enum: ['critical', 'high', 'medium', 'low'] },
        reason_sk: { type: 'string', description: 'One or two sentences' },
      },
    },
  },
};

function review() {
  requireMail();
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw safe('The review needs the secret CLAUDE_CODE_OAUTH_TOKEN');
  loadFirmware(root);
  const names = Object.keys(AREAS);
  const area = AREAS[process.env.AREA] ? process.env.AREA : names[Math.floor(Date.now() / (7 * 86400e3)) % names.length];
  console.log(`Reviewing: ${area}. The result goes by e-mail only.`);
  const state = loadState();
  const { findings } = agent({
    root, deep: true, result: FINDINGS,
    task: `Search this part of Holdline for security bugs that nobody has reported yet: ${AREAS[area]}.
The attackers that matter: somebody with a radio in range, with a stolen or opened household unit, with a cable or a paired phone, a visitor of the website, and somebody who opens an issue or a pull request.
Read the code completely. Follow untrusted data from where it enters to where it is used. Report only what you can show in the code, no style advice and no general hardening tips. Decisions and known limits in firmware/DECISIONS.md and firmware/README.md are not findings.

Already reported, do not repeat:
${state.findings.map((f) => `- ${f.file}: ${f.title_sk}`).join('\n') || '(nothing)'}`,
  });
  let real = [];
  if (findings.length) {
    const { results } = agent({
      root, result: CONFIRMED,
      task: `Another reviewer reported these security bugs. Try to disprove each one in the code: is the input really controlled by the attacker, is it checked somewhere else, can the state occur? Set "real" to true only if it holds.

<findings>
${JSON.stringify(findings.map((f, index) => ({ index, ...f })), null, 1)}
</findings>`,
    });
    real = results.filter((r) => r.real && findings[r.index]).map((r) => ({ ...findings[r.index], severity: r.severity, reason_sk: r.reason_sk })).sort(bySeverity);
  }
  if (real.length) {
    const attachments = [];
    const groups = [];
    for (const [i, f] of real.entries()) {
      const fix = i < MAX_FIXES ? prepareFix({ title: f.title_sk, findings: [f], name: `holdline-${area}-${i + 1}` }) : null;
      if (fix?.patch) attachments.push({ name: fix.attachment, data: fix.patch });
      groups.push({ title: f.title_sk, severity: f.severity, fix, findings: [{ ids: `${f.file}:${f.line}`, why: `${f.scenario_sk}\n${f.reason_sk}` }] });
    }
    const mail = compose({ kind: 'chyby vo vlastnom kóde', groups, runUrl: RUN_URL });
    mail.text += '\n\nTieto chyby nie sú verejné. Repozitár verejný je, preto z patchu nevznikol ani testovací build. Zostavíš si ho u seba: git am <patch> a firmware/household/build.sh <doska>.\n';
    send({ ...mail, attachments });
  }
  const today = new Date().toISOString().slice(0, 10);
  state.findings.push(...findings.map(({ title_sk, file }) => ({ title_sk, file, date: today })));
  state.findings = state.findings.slice(-100);
  saveState(state);
  console.log('Done.');
}

// ---- pull requests and test builds. These jobs run no agent; the first one can write but has no other secrets.

function publish(dir) {
  const env = { ...gitIdentity(), GH_TOKEN: process.env.GH_TOKEN };
  const builds = [];
  for (const kind of ['pins', 'crypto'].filter((k) => existsSync(join(dir, k)))) {
    for (const file of readdirSync(join(dir, kind)).filter((f) => f.endsWith('.patch'))) {
      const patch = join(dir, kind, file);
      const name = basename(file, '.patch');
      const branch = `security/${name}`;
      const touched = run('git', ['apply', '--numstat', '-z', patch], { cwd: root }).split('\0').filter(Boolean).map((l) => l.split('\t')[2]);
      if (!touched.length || !touched.every((f) => publishable(f, kind === 'crypto'))) throw new Error(`${file} changes files that a proposal may not change`);
      if (run('git', ['ls-remote', 'origin', `refs/heads/${branch}`], { cwd: root, env })) {
        console.log(`${branch} exists already`);
        continue;
      }
      run('git', ['checkout', '-q', '-B', branch, 'origin/main'], { cwd: root });
      run('git', ['am', '-q', patch], { cwd: root, env });
      run('git', ['push', '-q', 'origin', branch], { cwd: root, env });
      const title = run('git', ['log', '-1', '--format=%s'], { cwd: root }).trim();
      try {
        console.log(run('gh', ['pr', 'create', '--repo', REPO, '--base', 'main', '--head', branch, '--title', title, '--body-file', join(dir, kind, `${name}.md`)], { cwd: root, env }).trim());
      } catch (e) { // not allowed in the repository settings: the branch and the link in the e-mail are enough
        console.log(`Pushed ${branch}, but no pull request: ${String(e.stderr ?? e.message).trim()}`);
      }
      // A push with the token of a workflow starts no other workflow, so start them here.
      for (const workflow of workflowsFor(touched)) {
        run('gh', ['workflow', 'run', workflow, '--repo', REPO, '--ref', branch], { cwd: root, env });
        builds.push({ branch, workflow });
      }
    }
  }
  if (builds.length) output('builds', JSON.stringify(builds));
}

async function built() {
  const env = { GH_TOKEN: process.env.GH_TOKEN };
  const lines = [];
  let failed = 0;
  for (const { branch, workflow } of JSON.parse(process.env.BUILDS)) {
    let latest;
    for (let i = 0; i < 240 && latest?.status !== 'completed'; i++) { // two hours
      if (i) await new Promise((r) => setTimeout(r, 30_000));
      [latest] = JSON.parse(run('gh', ['run', 'list', '--repo', REPO, '--workflow', workflow, '--branch', branch, '--event', 'workflow_dispatch', '--limit', '1', '--json', 'status,conclusion,url'], { env }));
    }
    const ok = latest?.conclusion === 'success';
    if (!ok) failed++;
    lines.push(`${branch}`, `  ${workflow === 'firmware.yml' ? 'Firmvér pre všetky dosky' : 'Appka'}: ${ok ? 'hotový, testy prešli' : latest?.status === 'completed' ? 'ZLYHAL' : 'ešte beží'}`, `  ${latest?.url ?? ''}`, '');
  }
  send({
    subject: `[Holdline] testovací build: ${failed ? 'pozri výsledok' : 'hotový'}`,
    text: [...lines, 'Súbory sú na stránke behu dole v časti Artifacts, na prvé nahratie káblom je firmware.factory.bin.',
      'Build nie je podpísaný, jednotky ho cez Bluetooth neprijmú. Vydanie: zlúčiť pull request, vyskúšať na doske,',
      'dať tag firmware-v<verzia> a na počítači s kľúčmi spustiť tools/sign-ci.sh firmware-v<verzia>.', ''].join('\n'),
  });
  console.log('Build report sent.');
}

// ----

const mode = process.argv[2];
const work = {
  async scan() {
    const { items, candidates, problems } = await scan(root);
    for (const c of candidates) console.log([c.component, c.version, c.id, c.severity, c.title].join('\t'));
    console.error(`${items.length} components, ${candidates.length} entries`, problems);
  },
  known,
  review,
  'mail-test': async () => {
    send({ subject: '[Holdline] skúška', text: 'Security watch vie posielať maily. Toto je len skúška, nič netreba robiť.\n' });
    console.log('Test e-mail sent.');
  },
  publish: async () => publish(process.argv[3]),
  built,
}[mode];
if (!work) {
  console.error('usage: watch.mjs scan|known|review|mail-test|publish <dir>|built');
  process.exit(1);
}
try {
  await work();
} catch (e) {
  // The log is public. What an agent was working on in a review must not end up in it.
  console.error(mode === 'review' && !e.safe ? `Review failed: ${e.constructor.name}` : `Failed: ${e.message}`);
  process.exit(1);
}
