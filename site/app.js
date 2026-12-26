import { CONFIG } from './config.js?v=29';
import { esc, makeFill, navHtml } from './render.js?v=29';
import { META } from './content/meta.js?v=29';
import { EXTRA, mountEink, mountMesh, anchorize, buildIndex, mountPalette, reveal } from './extras.js?v=29';
import { ROUTES, LANG_CODES, href, parseLocation, parseOldHash, detectLang } from './routes.js?v=29';

// Loaded when they are needed: the texts of a language, the blackout demo and the lab under Solar.
const PARTS = {
  en: () => import('./content/en.js?v=29'),
  cs: () => import('./content/cs.js?v=29'),
  pl: () => import('./content/pl.js?v=29'),
  demo: () => import('./demo.js?v=29'),
  lab: () => import('./lab.js?v=29'),
};
const PART_OF = { demo: 'demo', solar: 'lab' }; // page -> part
const parts = {}; // the ones that are here
const load = async (name) => { parts[name] ||= await PARTS[name](); };
// Null when nothing is missing, so that a page whose parts are here opens at once.
function missing(page, l) {
  const names = [l, PART_OF[page]].filter((name) => name && !parts[name]);
  return names.length ? Promise.all(names.map(load)) : null;
}

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const fill = (html) => makeFill(T, lang)(html);

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// Language: the address decides, then the visitor's earlier choice, then the browser.
const fromEu = new URLSearchParams(location.search).get('from') === 'eu';
let lang = parseLocation(location).lang || store.get('lang');
if (!LANG_CODES.includes(lang)) lang = detectLang(navigator.languages?.length ? navigator.languages : [navigator.language], fromEu);
let T; // the texts of `lang`

// ---------- theme ----------
function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}
applyTheme(store.get('theme'));
$('#theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme
    ? document.documentElement.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches;
  const next = dark ? 'light' : 'dark';
  applyTheme(next);
  store.set('theme', next);
});

// ---------- language ----------
$$('#langs button').forEach((b) =>
  b.addEventListener('click', () => {
    const { page, anchor } = parseLocation(location);
    store.set('lang', b.dataset.lang);
    go(page, anchor, b.dataset.lang);
  }),
);

function showMenu(open) {
  document.body.classList.toggle('nav-open', open);
  $('#menu').setAttribute('aria-expanded', open);
}
$('#menu').addEventListener('click', () => showMenu(!document.body.classList.contains('nav-open')));

// ---------- routing ----------
let shown = null; // "lang/page" currently painted
function setLang(l) { lang = l; T = parts[l].default; }

// Where the reader was on each page of this visit, for Back and Forward. The number of an entry is in history.state.
const places = new Map();
let entry = 0;
// A new entry gets the next number: also one that the browser has made, for a plain "#anchor" link.
function readEntry() {
  if (history.state?.entry === undefined) history.replaceState({ entry: Math.max(entry, ...places.keys()) + 1 }, '');
  entry = history.state.entry;
}
readEntry();
window.addEventListener('scroll', () => places.set(entry, scrollY), { passive: true });

let wanted = 0; // grows with every click: what an earlier one has waited for is not opened any more
async function ready(page, l, url) {
  const me = ++wanted;
  const wait = missing(page, l);
  if (!wait) return true;
  try {
    await wait;
  } catch {
    // Without a connection the page that is open is worth more than an error message.
    if (me === wanted && navigator.onLine) location.href = url;
    return false;
  }
  return me === wanted;
}

async function go(page, anchor, l = lang) {
  const url = href(page, l, anchor);
  if (!await ready(page, l, url)) return;
  if (url !== location.pathname + location.hash) {
    history.pushState(null, '', url);
    readEntry();
  }
  const langChanged = l !== lang;
  setLang(l);
  if (shown === `${lang}/${page}` && anchor) showAnchor(anchor);
  else render(langChanged ? null : { top: 0 });
}

// Old "#/demo" links, "/", and addresses with a slug from another language all end up on the proper address.
function normalize() {
  const { lang: l, page, anchor } = parseLocation(location);
  if (l) setLang(l);
  const url = href(page, lang, anchor);
  if (url !== location.pathname + location.hash || fromEu) history.replaceState(history.state, '', url);
  return page;
}
window.addEventListener('popstate', async () => {
  readEntry();
  const top = places.get(entry);
  const to = parseLocation(location);
  if (!await ready(to.page, to.lang || lang, location.href)) return;
  const page = normalize();
  if (shown !== `${lang}/${page}`) render({ top: top ?? 0, kept: top !== undefined });
});

// The address inside this site that a link leads to, or null.
function target(a) {
  const raw = a.getAttribute('href');
  const old = parseOldHash(raw);
  if (old) return { lang, ...old };
  return /^\/(en|cs|pl)(\/|$)/.test(raw) ? parseLocation(new URL(raw, location.origin)) : null;
}
document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return;
  const to = target(a);
  if (!to) return;
  e.preventDefault();
  go(to.page, to.anchor, to.lang);
});

// ---------- pin diagram ----------
function wireBoard() {
  $$('.board-wrap').forEach((wrap) => {
    const pins = $$('.pin', wrap);
    const items = $$('.legend-list li', wrap);
    const set = (g) => {
      pins.forEach((p) => {
        const on = g && p.dataset.groups.split(' ').includes(g);
        p.classList.toggle('hl', !!on);
        $('.wire', p)?.classList.toggle('dim', !!g && !on);
      });
      items.forEach((i) => i.classList.toggle('hl', i.dataset.group === g));
    };
    items.forEach((i) => {
      i.addEventListener('mouseenter', () => set(i.dataset.group));
      i.addEventListener('focus', () => set(i.dataset.group));
      i.addEventListener('mouseleave', () => set(null));
      i.addEventListener('blur', () => set(null));
    });
    pins.forEach((p) => {
      if (!p.dataset.groups) return;
      p.addEventListener('mouseenter', () => set(p.dataset.groups.split(' ')[0]));
      p.addEventListener('mouseleave', () => set(null));
    });
  });
}

// ---------- render ----------
let unmounts = [];
const labPage = () => { const L = parts.lab.labStrings(lang); return `<h2 id="lab">${L.title}</h2><h2 id="packet">${L.pkt}</h2><h2 id="chirps">${L.chirp}</h2><h2 id="solar-lab">${L.sol}</h2>`; };
const indexCache = {};
const getIndex = () => (indexCache[parts.lab ? lang : `${lang} without lab`] ||= buildIndex(T, ROUTES, fill, { solar: fill(T.pages.solar) + (parts.lab ? labPage() : '') }));
const openPalette = mountPalette({
  getIndex,
  more: () => (parts.lab ? null : load('lab')), // it has headings of its own
  getStrings: () => EXTRA[lang] || EXTRA.en,
  go: (page, id) => go(page, id),
});
$('#search').addEventListener('click', openPalette);
if (!/Mac|iP(hone|ad)/.test(navigator.platform || navigator.userAgent)) $('#search kbd').textContent = 'Ctrl K';

function showAnchor(id) {
  const target = document.getElementById(id);
  if (!target) return false;
  if (target.matches('details')) target.open = true;
  target.scrollIntoView();
  target.classList.remove('flash-target'); void target.offsetWidth; target.classList.add('flash-target');
  return true;
}
// `to`: where another page opens; null when the same page changes its language or starts again.
function render(to = null) {
  const swap = () => paint(to);
  if (to && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(swap);
  else swap();
}
function setHead(page) {
  const [title, description] = META[lang][page];
  const url = 'https://holdline.cz' + href(page, lang);
  document.title = title;
  $('meta[name=description]').content = description;
  $('meta[property="og:title"]').content = title;
  $('meta[property="og:description"]').content = description;
  $('meta[property="og:url"]').content = url;
  $('link[rel=canonical]').href = url;
  // These describe the page that was loaded, not the one just opened.
  $$('link[hreflang], script[type="application/ld+json"], meta[name=robots]').forEach((el) => el.remove());
}
function paint(to) {
  const { page, anchor } = parseLocation(location);
  shown = `${lang}/${page}`;
  unmounts.forEach((u) => u()); unmounts = [];
  const X = EXTRA[lang] || EXTRA.en;
  document.documentElement.lang = lang;
  $$('#langs button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.lang === lang));
  $('#search').setAttribute('aria-label', `${X.search} (⌘K)`);
  $('#search .lbl').textContent = X.search;
  $('.brand').setAttribute('href', href('home', lang));
  $('#nav').innerHTML = navHtml(T, lang, page);
  $('#foot').innerHTML = fill(T.ui.footer);
  const main = $('#main');
  // The build already wrote this page's text into the HTML file; keep it on the first view, fill it in on later ones.
  if (main.dataset.prerendered !== shown) {
    setHead(page);
    main.innerHTML = fill(T.pages[page]);
  }
  delete main.dataset.prerendered;
  if (page === 'solar') { main.insertAdjacentHTML('beforeend', '<section class="lab-root"></section>'); unmounts.push(parts.lab.mountLab($('.lab-root', main), lang)); }
  anchorize(main, href(page, lang));
  showMenu(false);
  wireCopy();
  wireBoard();
  if (page === 'demo') unmounts.push(parts.demo.mountDemo($('#sim'), T.ui.demo));
  if (page === 'home') unmounts.push(mountEink(lang), mountMesh());
  ({ firmware: initFirmware, faq: initFaq }[page] || (() => {}))();
  // The link that was used is gone. Without this, the keyboard and a screen reader would start from the top of the site.
  if (to) main.focus({ preventScroll: true });
  if (to?.kept) window.scrollTo(0, to.top);
  else if (!(anchor && showAnchor(anchor)) && to) window.scrollTo(0, to.top);
  reveal(main);
}

function wireCopy() {
  $$('#main pre').forEach((pre) => {
    const b = document.createElement('button');
    b.className = 'copy';
    b.type = 'button';
    b.textContent = T.ui.copy;
    b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(($('code', pre) || pre).innerText.replace(/\s*#.*$/gm, '').trim()); b.textContent = T.ui.copied; } catch { b.textContent = '✗'; }
      setTimeout(() => (b.textContent = T.ui.copy), 1500);
    });
    pre.prepend(b);
  });
}

// ---------- verify ----------
const hexOf = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (s) => new Uint8Array((s.match(/../g) || []).map((h) => parseInt(h, 16)));
const sha256 = async (bytes) => hexOf(await crypto.subtle.digest('SHA-256', bytes));

function initFirmware() { initVerify(); initReleases(); }

function initVerify() {
  let files = {};
  const out = $('#v-result');
  const status = $('#v-status');
  const slots = $$('.drop');
  const update = () => {
    const n = Object.keys(files).length;
    status.textContent = T.ui.verify.waiting.replace('{n}', n);
    // An old verdict must not stand beside new files, also when it comes late.
    out.textContent = '';
    if (n === 3) { const these = files; runVerify(these, (html) => { if (these === files) out.innerHTML = html; }); }
  };
  slots.forEach((slot) => {
    const input = $('input', slot);
    const take = async (f) => {
      if (!f) return;
      const bytes = new Uint8Array(await f.arrayBuffer());
      files = { ...files, [slot.dataset.kind]: bytes };
      slot.classList.add('has');
      $('.fname', slot).textContent = `${f.name} · ${f.size.toLocaleString()} B`;
      update();
    };
    input.addEventListener('change', () => take(input.files[0]));
    slot.addEventListener('dragover', (e) => { e.preventDefault(); slot.classList.add('over'); });
    slot.addEventListener('dragleave', () => slot.classList.remove('over'));
    slot.addEventListener('drop', (e) => { e.preventDefault(); slot.classList.remove('over'); take(e.dataTransfer.files[0]); });
  });
  $('#v-reset').addEventListener('click', () => render());
  $('#v-demo').addEventListener('click', async () => {
    const names = { bin: 'firmware.bin', manifest: 'manifest.json', sig: 'manifest.sig' };
    try {
      const got = await Promise.all(Object.entries(names).map(async ([kind, name]) => {
        const r = await fetch('/releases/demo-0.0.1/' + name);
        if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
        return [kind, new Uint8Array(await r.arrayBuffer())];
      }));
      files = Object.fromEntries(got);
    } catch (e) {
      status.textContent = `${T.ui.verify.error}: ${e.message}`;
      return;
    }
    slots.forEach((slot) => {
      slot.classList.add('has');
      $('.fname', slot).textContent = `${names[slot.dataset.kind]} (demo)`;
    });
    update();
  });
}

async function runVerify(files, show) {
  const V = T.ui.verify;
  const rows = [];
  let pass = true;
  let test = false; // a version with a suffix (0.0.0-dev, 0.0.1-demo, 1.0.0-rc1) is never meant for deployment
  const row = (ok, label, detail) => { if (ok !== null && !ok) pass = false; rows.push({ ok, label, detail }); };
  try {
    const manifestText = new TextDecoder().decode(files.manifest);
    const manifest = JSON.parse(manifestText);
    const sig = JSON.parse(new TextDecoder().decode(files.sig));
    test = String(manifest.version).split('+')[0].includes('-');
    const pub = await (await fetch('/pubkey.json', { cache: 'no-store' })).json();
    const { ml_dsa65, ed25519 } = await import('./vendor/noble.js');

    const binHash = await sha256(files.bin);
    const entry = (manifest.files || []).find((f) => f.sha256?.toLowerCase() === binHash) || (manifest.files || [])[0];
    row(entry?.sha256?.toLowerCase() === binHash, V.hash, `${binHash}`);

    // Both signatures are always required. The manifest is the thing being checked, so it has no say in how.
    for (const alg of ['ML-DSA-65', 'Ed25519']) {
      let ok = false;
      try {
        if (alg === 'ML-DSA-65') ok = ml_dsa65.verify(unhex(sig[alg]), files.manifest, unhex(pub[alg]));
        else if (alg === 'Ed25519') ok = ed25519.verify(unhex(sig[alg]), files.manifest, unhex(pub[alg]));
      } catch { ok = false; }
      row(ok, `${V.sig} ${alg}`, ok ? V.sigOk : V.sigBad);
    }
    for (const alg of Object.keys(pub)) row(null, `${V.fp} ${alg}`, await sha256(unhex(pub[alg])));
    row(null, V.meta, `v${esc(manifest.version)} · ${esc(manifest.board)} · ${esc(manifest.upstream_commit)}${manifest.note ? ' · ' + esc(manifest.note) : ''}`);
  } catch (e) {
    pass = false;
    rows.push({ ok: false, label: V.error, detail: String(e.message || e) });
  }
  const verdict = !pass ? 'fail' : test ? 'test' : 'pass';
  show(`<div class="verdict ${verdict}">${V[verdict]}</div>
  ${verdict === 'test' ? `<div class="callout warn"><p>${V.testNote}</p></div>` : ''}
  <ul class="checks">${rows.map((r) => `<li class="${r.ok === null ? 'info' : r.ok ? 'ok' : 'bad'}"><span>${r.ok === null ? 'ⓘ' : r.ok ? '✓' : '✗'}</span><div><b>${esc(r.label)}</b><code>${esc(r.detail)}</code></div></li>`).join('')}</ul>
  <p class="small">${V.compare}</p>`);
}

// ---------- releases ----------
const LOCALE = { cs: 'cs-CZ', pl: 'pl-PL', en: 'en-GB' };
const fmtDate = (iso) => { const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString(LOCALE[lang], { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'; };

async function initReleases() {
  const el = $('#rel-list');
  try {
    const list = await (await fetch('/releases.json', { cache: 'no-store' })).json();
    const R = T.ui.releases;
    // Development and demo builds are labelled as such; a notice shows while there is nothing else to download.
    const kind = (r) => (/demo/i.test(r.version) ? 'DEMO' : /dev/i.test(r.version) ? 'TEST' : '');
    const notice = list.length && list.every(kind) ? `<div class="callout warn"><p>${R.testOnly}</p></div>` : '';
    el.innerHTML = notice + list.map((r) => `<details class="qa release">
      <summary><span class="name">${esc(r.board)} <span class="ver">v${esc(r.version)}</span></span>${kind(r) ? `<span class="pill warn">${kind(r)}</span>` : ''}</summary><div>
      ${(r.notes?.[lang] || r.note) ? `<p class="small">${esc(r.notes?.[lang] || r.note)}</p>` : ''}
      <dl class="meta"><dt>${R.board}</dt><dd><code>${esc(r.board)}</code></dd><dt>${R.commit}</dt><dd><code>${esc(r.upstream_commit)}</code></dd><dt>${R.built}</dt><dd>${esc(fmtDate(r.built_at))}</dd><dt>${R.algs}</dt><dd>${esc((r.signature_algs || []).join(' + '))}</dd></dl>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>${R.file}</th><th>${R.size}</th><th>SHA-256</th></tr></thead><tbody>${(r.files || []).map((f) => `<tr><td><a href="/${esc(r.path)}/${esc(f.name)}" download>${esc(f.name)}</a></td><td>${f.size.toLocaleString(LOCALE[lang])} B</td><td><code class="hash">${esc(f.sha256)}</code></td></tr>`).join('')}</tbody></table></div>
      <p class="links"><a href="/${esc(r.path)}/manifest.json" download>manifest.json</a> · <a href="/${esc(r.path)}/manifest.sig" download>manifest.sig</a> · <a href="${href('firmware', lang, 'verify')}">${R.verify} →</a></p>
    </div></details>`).join('') || `<p>${R.none}</p>`;
    // The list pushes the sections below it down, so go back to the one the address asks for.
    const { anchor } = parseLocation(location);
    if (anchor) document.getElementById(anchor)?.scrollIntoView();
  } catch {
    el.innerHTML = `<p>${T.ui.releases.none}</p>`;
  }
}

// ---------- FAQ: ask form + read-only channel ----------
// Country -> region -> district -> municipality. Lists: /data/cz.json, /data/pl.json = { region: { district: [names] } }.
const placeLists = {};
function initPlace(form) {
  const P = T.ui.ask.place;
  const box = $('#ask-place', form);
  const country = form.elements.country;
  const sels = ['region', 'district', 'municipality'].map((n) => form.elements[n]);
  let data = {}, run = 0;
  const fillSelect = (i) => {
    const code = country.value;
    const [r, d] = [sels[0].value, sels[1].value];
    const names = i === 0 ? Object.keys(data) : i === 1 ? Object.keys(data[r] || {}) : (data[r]?.[d] || []).slice();
    names.sort(new Intl.Collator(code === 'pl' ? 'pl' : 'cs').compare);
    sels[i].innerHTML = `<option value="">${P.pick}</option>` + names.map((n) => `<option>${esc(n)}</option>`).join('');
    sels[i].disabled = !names.length;
    if (names.length === 1) sels[i].value = names[0];
    if (i < 2) fillSelect(i + 1);
  };
  const setCountry = async () => {
    const code = country.value, me = ++run;
    const on = code === 'cz' || code === 'pl';
    box.hidden = !on;
    sels.forEach((s) => { s.required = on; });
    $('#ask-msg').textContent = '';
    data = {};
    fillSelect(0);
    if (!on) return;
    sels.forEach((s, i) => { s.closest('label').querySelector('.lbl').textContent = P[code][i]; });
    try {
      if (!placeLists[code]) {
        const res = await fetch(`/data/${code}.json`);
        if (!res.ok) throw new Error(res.status);
        placeLists[code] = await res.json();
      }
      if (me !== run) return;
      data = placeLists[code];
      fillSelect(0);
    } catch { if (me === run) $('#ask-msg').textContent = P.failed; }
  };
  country.addEventListener('change', setCountry);
  sels[0].addEventListener('change', () => fillSelect(1));
  sels[1].addEventListener('change', () => fillSelect(2));
  setCountry();
}

async function initFaq() {
  const form = $('#ask-form');
  if (form) initPlace(form);
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = new FormData(form);
    const q = String(d.get('question') || '').trim();
    if (q.length < 10) { $('#ask-msg').textContent = T.ui.ask.tooShort; return; }
    const params = new URLSearchParams({
      template: 'question.yml',
      title: `[Q] ${String(d.get('title') || q).slice(0, 80)}`,
      labels: 'question',
      question: q,
      topic: String(d.get('topic') || ''),
      municipality: d.get('municipality') ? [d.get('municipality'), d.get('district'), d.get('region'), String(d.get('country')).toUpperCase()].join(', ') : '',
      language: { en: 'English', cs: 'Čeština', pl: 'Polski' }[lang],
    });
    window.open(`https://github.com/${CONFIG.repo}/issues/new?${params}`, '_blank', 'noopener');
    $('#ask-msg').textContent = T.ui.ask.opened;
  });

  const el = $('#channel');
  try {
    const items = await (await fetch('/channel.json', { cache: 'no-store' })).json();
    const C = T.ui.channel;
    el.innerHTML = items.length
      ? items.map((it) => `<article class="post" id="q${esc(it.id)}">
          <header><span class="pill ${it.answer ? 'ok' : 'warn'}">${it.answer ? C.answered : C.pending}</span><time>${esc((it.asked_at || '').slice(0, 10))}</time>${it.municipality ? `<span class="small">${esc(it.municipality)}</span>` : ''}${it.original_lang && it.original_lang !== lang ? `<span class="small">${C.translatedFrom} ${esc(it.original_lang.toUpperCase())}</span>` : ''}</header>
          <h3>${esc(it.title?.[lang] || it.title?.en || '')}</h3>
          <p class="q">${esc(it.question?.[lang] || it.question?.en || '')}</p>
          ${it.answer ? `<div class="a"><b>${C.authority}</b><p>${esc(it.answer[lang] || it.answer.en)}</p></div>` : ''}
        </article>`).join('')
      : `<p class="empty">${C.empty}</p>`;
  } catch {
    el.innerHTML = `<p class="empty">${T.ui.channel.empty}</p>`;
  }
}

// The parts that this page does not need, once it is quiet: later clicks are then quick, and work without a connection.
function loadRest() {
  const { saveData, effectiveType = '' } = navigator.connection || {};
  if (saveData || effectiveType.includes('2g')) return;
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
  idle(() => Object.keys(PARTS).forEach((name) => load(name).catch(() => {})));
}

// When start.js is already opening another address, painting here would only flash.
if (!('leaving' in document.documentElement.dataset)) {
  const at = parseLocation(location);
  if (at.lang) lang = at.lang;
  (missing(at.page, lang) || Promise.resolve()).then(() => {
    setLang(lang);
    normalize();
    render();
    if (document.readyState === 'complete') loadRest();
    else window.addEventListener('load', loadRest, { once: true });
  });
}
