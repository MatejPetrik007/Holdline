#!/usr/bin/env node
// Security watch, run by .github/workflows/security-watch.yml.
//
//   node tools/security/watch.mjs scan            print what the databases list for our versions; no keys, no e-mail
//   node tools/security/watch.mjs night           the agents: judge what is new, review our own code, prepare fixes
//   node tools/security/watch.mjs publish <dir>   open pull requests from the proposals of the night, start test builds
//   node tools/security/watch.mjs report          on Mondays the full report, on other days only what is urgent
//   node tools/security/watch.mjs drop <codes>    forget fixes that the owner does not want
//   node tools/security/watch.mjs mail-test       send a test e-mail
//
// Each of them is a job of its own: the one with the agents cannot send and cannot push, the one that can push has no
// other secrets, and the one that sends runs no agent. What the report needs travels in the encrypted state.
//
// The repository is public, and so is every log line and artifact of its workflows. Hence:
// - Two kinds of fixes become a pull request: one that changes nothing but pinned versions, and one that replaces an
//   algorithm because an authority said so in public. The text names what is public anyway.
// - Everything else, and every judgement about what it means for Holdline, goes into the e-mail and nowhere else.
// - Steps that deal with our own code print nothing about their result.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agent, clock, loadFirmware, publishable, run } from './agent.mjs';
import { applies, gitIdentity, isMerged, isPublic, prepareFix, renewFix, tryTogether, workflowsFor, writeProposal } from './fixes.mjs';
import { cryptoUses } from './guidance.mjs';
import { bySeverity, requireMail, safe, send, urgentMail, weeklyMail } from './report.mjs';
import { scan } from './sources.mjs';
import { day, loadState, output, saveState, weeklyDue } from './state.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const REPO = process.env.GITHUB_REPOSITORY || 'MatejPetrik007/Holdline';
const RUN_URL = process.env.GITHUB_RUN_ID && `https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}`;
const PROPOSALS = process.env.PROPOSALS_DIR || join(root, 'build', 'proposals');
const MAX_PER_RUN = 30; // entries to judge; the rest waits for the next night
const MAX_FIXES = 5;
const MAX_TRIES = 7; // nights that one fix may take
const BROKEN_DAYS = 3; // a database may be down for a day or two before the run counts as failed, and then every two weeks
const MAX_DIFF = 150_000; // characters of a week's changes that an agent reads
const URGENT = ['critical', 'high'];

const AREAS = {
  protocol: 'the unit engine in firmware/household/core: parsing, reassembly, trust, signatures, key exchange, relay limits, questions, updates',
  module: 'the Meshtastic integration: firmware/household/module, patches, platformio, variants, and the scripts that build it',
  tools: 'tools/ (signing, the Q&A channel, page generation) and .github/workflows: secrets, permissions, injection, the release path',
  site: 'site/: the signature verifier, rendering of channel and form data, links, the question form',
};

const git = (...args) => run('git', args, { cwd: root }).trim();
const gh = (...args) => run('gh', args, { env: { GH_TOKEN: process.env.GH_TOKEN } });
const ghJson = (...args) => JSON.parse(gh(...args));

// ---- what has to change

function addItem(state, { key, kind, area, title, severity, findings, refs = [] }) {
  const open = kind !== 'own' && state.items.find((i) => i.key === key);
  if (!open) {
    const code = createHash('sha512').update([key, ...findings.map((f) => f.id)].join('\n')).digest('hex').slice(0, 6);
    state.items.push({ code, key, kind, area, title, severity, findings, refs, since: day() });
    return;
  }
  // Another bug in something that is being fixed already: one change has to solve both.
  open.findings = [...open.findings, ...findings].sort(bySeverity);
  open.severity = open.findings[0].severity;
  open.refs = open.refs.length && refs.length ? [...open.refs, ...refs] : [];
  again(open);
}

function again(item) {
  Object.assign(item, { again: (item.again ?? 0) + 1, replaces: item.published ?? item.replaces, fix: null, unfinished: item.fix?.patch ?? item.unfinished, published: null, tries: 0, told: null });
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
  if (candidates.some((c) => !/^(npm|pypi|action|pub|maven|crypto):|^guidance$/.test(c.component))) loadFirmware(root);
  return agent({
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
  }).verdicts;
}

// A new version of ours, or a new fixed version, makes an old bug worth another look.
const stateId = (c) => [c.id, c.component, c.version, c.fixed.join(',')].join('|');
// The same bug may be listed under another of its names tomorrow.
const names = (c) => [c.id, ...c.aliases].map((id) => [id, c.component, c.version].join('|'));

async function known(state) {
  const { items: pinned, candidates, problems, releases } = await scan(root, { isKnown: (c) => stateId(c) in state.handled });
  state.broken = Object.fromEntries(Object.entries(problems).map(([k, error]) => [k, { days: (state.broken[k]?.days ?? 0) + 1, error }]));
  if (!Object.keys(problems).some((k) => k.startsWith('GitHub: '))) state.releases = releases;
  const items = [...pinned, ...cryptoUses(root)];
  const waiting = candidates.filter((c) => !state.handled[stateId(c)]);
  const fresh = waiting.slice(0, MAX_PER_RUN).map((c, i) => ({ ref: `B${i + 1}`, ...c }));
  state.backlog = waiting.length;
  console.log(`${items.length} components, ${candidates.length} entries, ${waiting.length} not judged yet, ${fresh.length} now`);

  const byRef = new Map(fresh.map((c) => [c.ref, c]));
  const verdicts = fresh.length ? triage(fresh, items).filter((v) => byRef.has(v.ref)) : [];
  // One item per component: a single update often solves several bugs.
  const groups = new Map();
  for (const v of verdicts) {
    const c = byRef.get(v.ref);
    state.news.push({ id: c.id, component: c.component, title: c.title, url: c.url, severity: v.severity, verdict: v.verdict, why: v.why_sk });
    if (v.verdict !== 'affected') continue;
    const item = items.find((i) => i.component === v.component);
    const key = item ? v.component : c.id;
    if (!groups.has(key)) {
      groups.set(key, { key, kind: key.startsWith('crypto:') ? 'crypto' : 'known', title: item ? `${item.name}${item.components ? ':' : ''} ${item.version}` : c.title, findings: [], candidates: [] });
    }
    groups.get(key).candidates.push(c);
    groups.get(key).findings.push({ id: c.id, ids: [c.id, ...c.aliases].join(', '), url: c.url, why: v.why_sk, action: v.action_sk, severity: v.severity, fixed_in: c.fixed, details: c.details });
  }
  for (const { candidates: from, ...g } of groups.values()) {
    g.findings.sort(bySeverity);
    // News disappear from the page of an authority after a while, so their absence proves nothing.
    addItem(state, { ...g, severity: g.findings[0].severity, refs: from.some((c) => c.component === 'guidance') ? [] : from.flatMap(names) });
  }
  for (const v of verdicts) {
    state.handled[stateId(byRef.get(v.ref))] = day();
    state.backlog--;
  }
  // The databases no longer list any of its bugs for the versions in main: solved, by whatever change.
  if (Object.keys(problems).length) return;
  const listed = new Set(candidates.flatMap(names));
  close(state, (i) => i.refs.length && !i.refs.some((r) => listed.has(r)) && 'vyriešené, pre naše verzie už nie je v databázach');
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

// A second agent tries to disprove them. What is left becomes an item.
function confirm(state) {
  const { area, findings } = state.unconfirmed;
  const { results } = agent({
    root, result: CONFIRMED,
    task: `Another reviewer reported these security bugs. Try to disprove each one in the code: is the input really controlled by the attacker, is it checked somewhere else, can the state occur? Set "real" to true only if it holds.

<findings>
${JSON.stringify(findings.map((f, index) => ({ index, ...f })), null, 1)}
</findings>`,
  });
  const real = results.filter((r) => r.real && findings[r.index]);
  for (const r of real) {
    const f = findings[r.index];
    const place = `${f.file}:${f.line}`;
    addItem(state, { key: place, kind: 'own', area, title: f.title_sk, severity: r.severity, findings: [{ id: `${place} ${f.title_sk}`, ids: place, why: `${f.scenario_sk}\n${r.reason_sk}`, severity: r.severity }] });
  }
  state.unconfirmed = null;
  return real.length;
}

function remember(state, area, findings) {
  state.findings = [...state.findings, ...findings.map(({ title_sk, file }) => ({ title_sk, file }))].slice(-100);
  state.unconfirmed = findings.length ? { area, findings } : null;
  saveState(state); // the search is the expensive part; a limit must not lose it
}

const reported = (state) => `Already reported, do not repeat:
${state.findings.map((f) => `- ${f.file}: ${f.title_sk}`).join('\n') || '(nothing)'}`;

function review(state) {
  if (state.unconfirmed) confirm(state);
  const area = Object.keys(AREAS)[state.area % Object.keys(AREAS).length];
  loadFirmware(root);
  const { findings } = agent({
    root, deep: true, result: FINDINGS,
    task: `Search this part of Holdline for security bugs that nobody has reported yet: ${AREAS[area]}.
The attackers that matter: somebody with a radio in range, with a stolen or opened household unit, with a cable or a paired phone, a visitor of the website, and somebody who opens an issue or a pull request.
Read the code completely. Follow untrusted data from where it enters to where it is used. Report only what you can show in the code, no style advice and no general hardening tips. Decisions and known limits in firmware/DECISIONS.md and firmware/README.md are not findings.

${reported(state)}`,
  });
  state.area++;
  state.reviewed = { area, date: day() };
  remember(state, area, findings);
  if (findings.length) confirm(state);
}

const CHANGES = {
  changes: {
    type: 'array', description: 'At most 8, the important ones first. Put commits that belong together into one entry',
    items: {
      type: 'object', additionalProperties: false, required: ['what_sk', 'effect_sk', 'watch_sk'],
      properties: {
        what_sk: { type: 'string', description: 'What changed and how it works now, one or two plain sentences' },
        effect_sk: { type: 'string', description: 'What it means for units, the crisis centre, the apps or releases. Empty if nothing' },
        watch_sk: { type: 'string', description: 'What the owner has to test, set up or keep in mind because of it. Empty if nothing' },
      },
    },
  },
  ...FINDINGS,
};

function repoChanges(state) {
  let base = state.head;
  try { git('cat-file', '-e', `${base}^{commit}`); } catch { base = null; } // the first report, or main was rewritten
  base ??= git('rev-list', '-1', '--before=7 days ago', 'HEAD') || git('rev-list', '--max-parents=0', 'HEAD').split('\n')[0];
  const commits = git('log', '--no-merges', '--format=%h %an: %s', `${base}..HEAD`).split('\n').filter(Boolean);
  state.repo = { commits: commits.length, changes: [], compare: `https://github.com/${REPO}/compare/${base.slice(0, 12)}...${git('rev-parse', 'HEAD').slice(0, 12)}` };
  const head = git('rev-parse', 'HEAD');
  if (!commits.length) return;
  const diff = git('diff', base, 'HEAD', '--', '.', ':!*.lock', ':!*package-lock.json', ':!site/vendor', ':!*.svg');
  const { changes, findings } = agent({
    root, result: CHANGES,
    task: `These commits went into main since the last weekly report. Explain to the owner what changed, and search the changes for security bugs that they brought in. Look at the rest of the code where you need it. An empty list of findings is a good answer.

<commits>
${commits.slice(0, 200).join('\n')}
</commits>

<files>
${git('diff', '--stat=140', base, 'HEAD').slice(-8000)}
</files>

<diff>
${diff.slice(0, MAX_DIFF)}${diff.length > MAX_DIFF ? '\n[cut; read the other files with your tools]' : ''}
</diff>

${reported(state)}`,
  });
  Object.assign(state.repo, { changes, head }); // without them the next report starts at the same place again
  remember(state, 'repo', findings);
  if (findings.length) confirm(state);
}

// ---- from night to night

function close(state, reason) {
  state.items = state.items.filter((item) => {
    const how = reason(item);
    if (how) state.done.push({ title: item.title, how, url: item.published });
    return !how;
  });
}

const branchOf = (item) => `security/${item.fix.name}`;
// Anybody can open a pull request from a fork whose branch has the same name.
const pullRequest = (item) => ghJson('pr', 'list', '--repo', REPO, '--head', branchOf(item), '--state', 'all', '--limit', '50', '--json', 'url,state,isCrossRepository').find((p) => !p.isCrossRepository);

// What the owner did with the fixes, and whether they still fit on main.
function follow(state, weekly) {
  close(state, (i) => i.fix?.patch && isMerged(root, i) && 'je v main');
  close(state, (i) => i.published && pullRequest(i)?.state === 'CLOSED' && 'pull request si zavrel bez zlúčenia, už to nepripomínam');
  for (const item of state.items.filter((i) => i.fix?.patch)) {
    if (!applies(root, item.fix.patch)) again(item);
    else if (weekly && !item.published) {
      const fix = renewFix(root, item);
      if (fix) item.fix = fix;
      else again(item);
    }
  }
}

function fixes(state) {
  let cut;
  for (const item of state.items.filter((i) => !i.fix).sort(bySeverity).slice(0, MAX_FIXES)) {
    const fix = prepareFix(root, item);
    item.tries = (item.tries ?? 0) + 1;
    if (fix.patch && !fix.passed && item.tries < 3) item.unfinished = fix.patch; // once more tomorrow
    else if (!fix.limit && !fix.error) Object.assign(item, { fix, unfinished: null });
    else {
      if (fix.unfinished) item.unfinished = fix.unfinished;
      if (item.tries >= MAX_TRIES) item.fix = { files: [], error: fix.error ?? `agent ju nestihol ani za ${MAX_TRIES} nocí` };
    }
    saveState(state);
    cut ??= fix.limit;
    if (fix.limit === 'plan' || Date.now() > clock.end - 10 * 60e3) break;
  }
  if (cut) throw Object.assign(safe('Some fixes were cut off.'), { limit: cut });
}

// The agents stop at five in the morning in Prague. A run started by hand later in the day gets three hours.
function bedtime(now = new Date()) {
  const [h, m] = now.toLocaleTimeString('en-GB', { timeZone: 'Europe/Prague' }).split(':').map(Number);
  return now.getTime() + Math.max((5 * 60 - h * 60 - m) * 60e3, h < 3 ? 0 : 180 * 60e3);
}

const STEPS = {
  known: 'kontrola databáz a úradov', follow: 'kontrola starších opráv', review: 'hľadanie chýb vo vlastnom kóde',
  repo: 'prehľad zmien v repe', fixes: 'príprava opráv', together: 'skúška všetkých patchov naraz',
};

async function night() {
  if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw safe('The secret CLAUDE_CODE_OAUTH_TOKEN is not set');
  const state = loadState();
  const weekly = process.env.WEEKLY === 'true' || weeklyDue(state);
  output('weekly', weekly);
  state.weekly ??= weekly ? null : day();
  clock.end = bedtime();
  console.log(`${weekly ? 'The weekly report is due' : 'No weekly report'}; agents work until ${new Date(clock.end).toISOString()}`);

  const failed = [];
  const step = async (name, work) => {
    try {
      await work();
      delete state.notes[name];
    } catch (e) {
      state.notes[name] = `${STEPS[name]}: ${e.limit === 'plan' ? 'došiel limit predplatného' : e.limit ? 'nestihlo sa to do rána' : 'chyba'}${e.limit ? ', agent pokračuje ďalšiu noc' : ` (${e.message.split('\n')[0]})`}`;
      // The log is public. What an agent was working on must not end up in it.
      console.log(`${name}: ${e.safe || name === 'known' ? e.message : e.constructor.name}`);
      if (!e.limit) failed.push(name);
    }
    saveState(state);
  };

  await step('known', () => known(state));
  await step('follow', () => follow(state, weekly));
  // From Saturday on, so that a limit of the plan still leaves a night or two.
  const weekend = [0, 1, 6].includes(new Date(day()).getUTCDay());
  if (!state.reviewed && (weekend || weekly)) await step('review', () => review(state));
  if (weekly) await step('repo', () => repoChanges(state));
  await step('fixes', () => fixes(state));
  const own = state.items.filter((i) => i.kind === 'own' && i.fix?.patch && i.fix.passed);
  if (weekly) await step('together', () => { state.together = own.length > 1 ? tryTogether(root, own) : null; });
  saveState(state);

  const proposals = state.items.filter((i) => isPublic(i) && !i.published);
  for (const item of proposals) writeProposal(PROPOSALS, item);
  if (proposals.length) output('proposals', 'true');
  const long = Object.entries(state.broken).filter(([, { days }]) => days % 14 === BROKEN_DAYS);
  if (long.length) throw new Error(`No data for ${BROKEN_DAYS} days or more: ${long.map(([k, { error }]) => `${k} (${error})`).join(', ')}`);
  if (failed.length) throw new Error(`These steps did not work: ${failed.join(', ')}`);
  console.log('Done.');
}

// ---- pull requests and test builds. This job runs no agent; it can write but has no other secrets.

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

// ---- the e-mail. This job runs no agent either.

const latestRun = (branch, workflow) =>
  ghJson('run', 'list', '--repo', REPO, '--workflow', workflow, '--branch', branch, '--event', 'workflow_dispatch', '--limit', '1', '--json', 'status,conclusion,url')[0];

async function report() {
  requireMail();
  const state = loadState();
  const weekly = process.env.WEEKLY === 'true' || weeklyDue(state);
  delete state.notes.night;
  if (!['success', 'skipped', undefined].includes(process.env.NIGHT) && !Object.keys(state.notes).length) state.notes.night = 'dnešný beh agentov zlyhal';

  const wait = JSON.parse(process.env.BUILDS || '[]');
  for (let i = 0; i < 180 && wait.some(({ branch, workflow }) => latestRun(branch, workflow)?.status !== 'completed'); i++) { // 90 minutes
    await new Promise((r) => setTimeout(r, 30_000));
  }
  const isUrgent = (i) => URGENT.includes(i.severity) && i.told !== (i.fix ? 'fix' : 'bug');
  const questions = state.news.filter((n) => n.verdict === 'needs_human' && (weekly || (URGENT.includes(n.severity) && !n.told)));
  const items = (weekly ? state.items : state.items.filter(isUrgent)).sort(bySeverity);
  for (const item of state.items.filter(isPublic)) {
    const pr = pullRequest(item);
    const pushed = pr || ghJson('api', `repos/${REPO}/git/matching-refs/heads/${branchOf(item)}`).length;
    item.published = pr?.url ?? (pushed ? `https://github.com/${REPO}/compare/main...${branchOf(item)}?expand=1` : null);
    item.builds = pushed ? workflowsFor(item.fix.files).map((workflow) => ({ workflow, ...latestRun(branchOf(item), workflow) })) : [];
  }

  if (weekly || items.length || questions.length) {
    const mail = { state, items, questions, runUrl: RUN_URL };
    send({
      ...(weekly ? weeklyMail(mail) : urgentMail(mail)),
      attachments: items.filter((i) => i.fix?.patch && !i.published).map((i) => ({ name: `${i.fix.name}.patch`, data: i.fix.patch })),
    });
    console.log(weekly ? 'Weekly report sent.' : 'Report sent.');
  } else console.log('Nothing urgent, no report.');
  for (const i of items) i.told = i.fix ? 'fix' : 'bug';
  for (const q of questions) q.told = true;
  if (weekly) Object.assign(state, { weekly: day(), head: state.repo?.head ?? state.head, news: [], done: [], reviewed: null, repo: null });
  saveState(state);
}

function drop(codes) {
  const state = loadState();
  const wanted = codes.split(/[\s,]+/).filter(Boolean);
  const before = state.items.length;
  state.items = state.items.filter((i) => !wanted.includes(i.code));
  saveState(state);
  console.log(`${before - state.items.length} of ${wanted.length} dropped.`);
  if (before - state.items.length !== wanted.length) throw safe('A code was not found. The codes are in the last report.');
}

// ----

const [mode, argument] = process.argv.slice(2);
const work = {
  async scan() {
    const { items, candidates, problems, releases } = await scan(root);
    for (const c of candidates) console.log([c.component, c.version, c.id, c.severity, c.title].join('\t'));
    console.error(`${items.length} components, ${candidates.length} entries`, problems, releases.map((r) => `${r.repo} ${r.tag}`));
  },
  night,
  publish: async () => publish(argument),
  report,
  drop: async () => drop(argument ?? ''),
  'mail-test': async () => {
    send({ subject: '[Holdline] skúška', text: 'Security watch vie posielať maily. Toto je len skúška, nič netreba robiť.\n' });
    console.log('Test e-mail sent.');
  },
}[mode];
if (!work) {
  console.error('usage: watch.mjs scan|night|publish <dir>|report|drop <codes>|mail-test');
  process.exit(1);
}
try {
  await work();
} catch (e) {
  console.error(mode === 'report' && !e.safe ? `Failed: ${e.constructor.name}` : `Failed: ${e.message}`);
  process.exit(1);
}
