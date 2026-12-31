// Turns the content strings into HTML. No DOM access, so both the browser (app.js) and the build (tools/pages.mjs) use it.
import { CONFIG } from './config.js?v=34';
import { PINS, BOM, BOM_ADDONS, BOM_SIGN, COMPUTE } from './pins.js?v=34';
import { ROUTES, HIDDEN, href, localizeLinks } from './routes.js?v=34';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let T, lang; // set on every makeFill() call, before anything below runs

export const navHtml = (strings, l, page) => ROUTES.filter((r) => !HIDDEN.includes(r))
  .map((r) => `<a href="${href(r, l)}" ${r === page ? 'aria-current="page"' : ''}>${strings.ui.nav[r]}</a>`).join('');

export const makeFill = (strings, l) => (html) => { T = strings; lang = l; return fill(html); };

// ---------- tables ----------
function pinTable(rows) {
  const c = T.ui.pinCols;
  return `<div class="tbl-wrap"><table class="tbl pins"><thead><tr><th>${c[0]}</th><th>${c[1]}</th><th>${c[2]}</th><th>${c[3]}</th></tr></thead><tbody>${rows
    .map(([part, sig, gpio, fn]) => `<tr><td>${esc(part)}</td><td><code>${esc(sig)}</code></td><td><span class="gpio">${typeof gpio === 'number' ? 'GPIO' + gpio : esc(gpio)}</span></td><td>${esc(fn[lang])}</td></tr>`)
    .join('')}</tbody></table></div>`;
}
const tr = (x) => (x && typeof x === 'object' ? x[lang] : x);
const buyLinks = (buy) => `<span class="buy">${buy.map(([l, u]) => `<a href="${esc(u)}" rel="noopener nofollow" target="_blank">${esc(l)}</a>`).join('')}</span>`;
function bomTable(rows) {
  const c = T.ui.bomCols;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${c.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr><td><b>${esc(tr(r.part))}</b></td><td>${esc(tr(r.ex))}</td><td>${esc(tr(r.note))}</td><td>${buyLinks(r.buy)}</td></tr>`)
    .join('')}</tbody></table></div><p class="small">${T.ui.shopNote}</p>`;
}
function computeTable() {
  const c = T.ui.computeCols;
  return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${c.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${COMPUTE
    .map((r) => `<tr><td><b>${esc(tr(r.tier))}</b></td><td>${esc(tr(r.hw))}</td><td>${esc(tr(r.gpu))}</td><td>${esc(tr(r.does))}</td><td style="white-space:nowrap">${esc(r.power)}</td></tr>`)
    .join('')}</tbody></table></div>`;
}

// ---------- releases ----------
const LOCALE = { cs: 'cs-CZ', pl: 'pl-PL', en: 'en-GB' };
const fmtDate = (iso, l) => { const d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString(LOCALE[l], { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC'; };
export function releasesHtml(list, strings, l) {
  const R = strings.ui.releases;
  // Development and demo builds are labelled as such; a notice shows while there is nothing else to download.
  const kind = (r) => (/demo/i.test(r.version) ? 'DEMO' : /dev/i.test(r.version) ? 'TEST' : '');
  const notice = list.length && list.every(kind) ? `<div class="callout warn"><p>${R.testOnly}</p></div>` : '';
  // One entry for each board. The list starts with the newest release, so that one comes first and the older ones fold
  // out below it. A demo is no firmware for its board, so it stays an entry of its own.
  const boards = new Map();
  for (const r of list) {
    const key = kind(r) === 'DEMO' ? r.path : r.board;
    boards.set(key, [...(boards.get(key) || []), r]);
  }
  const pill = (r) => (kind(r) ? `<span class="pill warn">${kind(r)}</span>` : '');
  const version = (r) => `<span class="ver">v${esc(r.version)}</span> <span class="when">${R.built} ${esc(fmtDate(r.built_at, l))}</span>`;
  const files = (r) => `${(r.notes?.[l] || r.note) ? `<p class="small">${esc(r.notes?.[l] || r.note)}</p>` : ''}
    <dl class="meta"><dt>${R.board}</dt><dd><code>${esc(r.board)}</code></dd><dt>${R.commit}</dt><dd><code>${esc(r.upstream_commit)}</code></dd><dt>${R.algs}</dt><dd>${esc((r.signature_algs || []).join(' + '))}</dd></dl>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>${R.file}</th><th>${R.size}</th><th>SHA-256</th></tr></thead><tbody>${(r.files || []).map((f) => `<tr><td><a href="/${esc(r.path)}/${esc(f.name)}" download>${esc(f.name)}</a></td><td>${f.size.toLocaleString(LOCALE[l])} B</td><td><code class="hash">${esc(f.sha256)}</code></td></tr>`).join('')}</tbody></table></div>
    <p class="links"><a href="/${esc(r.path)}/manifest.json" download>manifest.json</a> · <a href="/${esc(r.path)}/manifest.sig" download>manifest.sig</a> · <a href="${href('firmware', l, 'verify')}">${R.verify} →</a></p>`;
  return notice + [...boards.values()].map(([newest, ...older]) => `<details class="qa release">
    <summary><span class="name">${esc(newest.board)} <span class="ver">v${esc(newest.version)}</span></span>${pill(newest)}</summary><div>
    <p class="newest">${version(newest)}</p>
    ${files(newest)}
    ${older.map((r) => `<details class="older"><summary><span class="name">${version(r)}</span>${pill(r)}</summary><div>${files(r)}</div></details>`).join('')}
  </div></details>`).join('') || `<p>${R.none}</p>`;
}

// ---------- ESP32-S3-DevKitC-1 pin diagram ----------
const GROUP_COLOR = { epaper: '#2f7de1', radio: '#dd7a1f', power: '#d23f31', gnd: '#7b8088', battery: '#8e44ad', addon: '#0d9b6c', ui: '#a08a2c' };
function pinGroups() {
  const m = {};
  const add = (gpio, group, label) => (m[gpio] ||= []).push({ group, label });
  for (const [part, sig, gpio] of PINS.diy) {
    if (typeof gpio !== 'number') continue;
    const group = part === 'E-paper' ? 'epaper' : part === 'SX1262' ? 'radio' : part === 'Battery' ? 'battery' : 'ui';
    add(gpio, group, `${part === 'Battery' ? 'VBAT sense' : part === 'Button' ? 'BOOT' : part + ' ' + sig}`);
  }
  for (const [part, sig, gpio] of PINS.addons) add(gpio, 'addon', `${part.replace(' (basic)', '').replace('Braille keyboard', 'Braille')} ${sig.split(' ')[0]}`);
  return m;
}
function boardSvg() {
  const B = T.ui.board;
  const pg = pinGroups();
  const top = 192, step = 23, bx = 230, bw = 160;
  const rows = PINS.header.J1.length;
  const h = top + rows * step + 50;
  let pins = '';
  const side = (list, isLeft) => list.forEach((p, i) => {
    const y = top + i * step;
    const x = isLeft ? bx + 10 : bx + bw - 26;
    const name = typeof p === 'number' ? String(p) : p;
    let tags = typeof p === 'number' ? pg[p] || [] : [];
    if (p === '3V3' && i === 0) tags = [{ group: 'power', label: B.v33 }];
    if (p === 'GND' && ((isLeft && i === rows - 1) || (!isLeft && i === 0))) tags = [{ group: 'gnd', label: B.gnd }];
    const used = tags.length > 0;
    const groups = [...new Set(tags.map((t) => t.group))].join(' ');
    const col = used ? GROUP_COLOR[tags[0].group] : '';
    const tagW = 150, tx = isLeft ? 8 : bx + bw + 52;
    pins += `<g class="pin${used ? ' used' : ''}" data-groups="${groups}" data-gpio="${esc(name)}">`;
    if (used) {
      const lx1 = isLeft ? tx + tagW : x + 16, lx2 = isLeft ? x : tx;
      pins += `<path class="wire" d="M${lx1} ${y + 8}H${lx2}" stroke="${col}"/>`;
      pins += `<rect x="${tx}" y="${y - 1}" width="${tagW}" height="18" rx="9" fill="${col}" style="fill:${col};stroke:none"/><text x="${tx + tagW / 2}" y="${y + 12}" text-anchor="middle" style="fill:#fff;font-weight:700;font-size:10.5px">${esc(tags.map((t) => t.label).join(' · '))}</text>`;
    }
    pins += `<rect x="${x}" y="${y}" width="16" height="16" rx="3" ${used ? `style="stroke:${col}"` : ''}/>`;
    pins += `<text x="${isLeft ? x + 22 : x - 6}" y="${y + 12}" text-anchor="${isLeft ? 'start' : 'end'}">${typeof p === 'number' ? 'IO' + p : esc(p)}</text></g>`;
  });
  side(PINS.header.J1, true);
  side(PINS.header.J3, false);
  const svg = `<svg class="board" viewBox="0 0 620 ${h}" role="img" aria-label="${esc(B.aria)}">
    <text x="310" y="26" text-anchor="middle" style="font-size:13px;font-weight:700;fill:var(--ink)">ESP32-S3-DevKitC-1</text>
    <text x="310" y="44" text-anchor="middle" style="font-size:10.5px;fill:var(--muted)">${esc(B.sub)}</text>
    <rect x="${bx}" y="${top - 132}" width="${bw}" height="${rows * step + 152}" rx="10" style="fill:#13324a;stroke:var(--ink);stroke-width:1.5"/>
    <rect x="${bx + 22}" y="${top - 122}" width="${bw - 44}" height="96" rx="4" style="fill:#c9ccd1;stroke:#8a8f97"/>
    <rect x="${bx + 36}" y="${top - 108}" width="${bw - 72}" height="68" rx="3" style="fill:#2b2f36"/>
    <text x="${bx + bw / 2}" y="${top - 78}" text-anchor="middle" style="fill:#d7dbe0;font-size:10px">ESP32-S3</text>
    <text x="${bx + bw / 2}" y="${top - 64}" text-anchor="middle" style="fill:#d7dbe0;font-size:8.5px">WROOM-1</text>
    <rect x="${bx + 30}" y="${top + rows * step + 4}" width="34" height="18" rx="3" style="fill:#c9ccd1"/><rect x="${bx + bw - 64}" y="${top + rows * step + 4}" width="34" height="18" rx="3" style="fill:#c9ccd1"/>
    <text x="${bx + 47}" y="${top + rows * step + 34}" text-anchor="middle" style="font-size:8px;fill:var(--muted)">USB-UART</text><text x="${bx + bw - 47}" y="${top + rows * step + 34}" text-anchor="middle" style="font-size:8px;fill:var(--muted)">USB</text>
    <text x="${bx + 18}" y="${top - 12}" style="font-size:9px;fill:#9fb3c8">J1</text><text x="${bx + bw - 18}" y="${top - 12}" text-anchor="end" style="font-size:9px;fill:#9fb3c8">J3</text>
    ${pins}</svg>`;
  const legend = `<ul class="legend-list">${Object.entries(B.groups).map(([g, [name, desc]]) => `<li data-group="${g}" tabindex="0"><i style="background:${GROUP_COLOR[g]}"></i><b>${name}</b><span class="small">${desc}</span></li>`).join('')}</ul>`;
  return `<div class="board-wrap">${svg}<div>${legend}<p class="small">${B.note}</p></div></div>`;
}
function powerTable() {
  return `<ol class="chain">${PINS.power.map(([n, what, how]) => `<li><b>${esc(what[lang])}</b><span>${esc(how[lang])}</span></li>`).join('')}</ol>`;
}

const DEVICE = `<svg class="device" viewBox="0 0 420 360" role="img" aria-label="E-Ink mesh node with solar panel">
  <defs><pattern id="cells" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#1f3b5c"/><path d="M0 0H22V22" fill="none" stroke="#5f86b3" stroke-width="1"/></pattern></defs>
  <g transform="translate(250 18) rotate(8)"><rect width="150" height="104" rx="6" fill="url(#cells)" stroke="var(--ink)" stroke-width="3"/><path d="M75 104v40" stroke="var(--ink)" stroke-width="3"/></g>
  <g fill="none" stroke="var(--accent)" stroke-width="3" stroke-linecap="round" opacity=".8" class="arcs"><path d="M78 70a26 26 0 0 1 0-36"/><path d="M64 82a44 44 0 0 1 0-60"/></g>
  <rect x="90" y="20" width="8" height="90" rx="4" fill="var(--ink)"/>
  <rect x="40" y="100" width="300" height="230" rx="22" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>
  <rect x="62" y="122" width="256" height="150" rx="6" fill="#e9e7df" stroke="var(--ink)" stroke-width="2"/>
  <g font-family="ui-monospace, Menlo, monospace" fill="#16171a" class="eink-ghost"></g>
  <g font-family="ui-monospace, Menlo, monospace" fill="#16171a" class="eink-text"></g>
  <rect x="63" y="123" width="254" height="148" rx="5" class="eink-flash"/>
  <circle cx="100" cy="300" r="9" fill="var(--ink)"/><circle cx="280" cy="300" r="5" fill="var(--accent)" class="led"/>
  <g fill="var(--muted)"><rect x="150" y="296" width="80" height="8" rx="4"/></g>
</svg>`;

function fill(html) {
  return localizeLinks(html
    .replaceAll('{{DEVICE}}', DEVICE)
    .replaceAll('{{UP}}', `<a href="https://github.com/meshtastic/firmware" rel="noopener">${T.ui.up}</a>`)
    .replaceAll('{{UP_DOCS}}', `<a href="https://meshtastic.org/docs/" rel="noopener">${T.ui.up}</a>`)
    .replaceAll('{{PINS_HELTEC}}', pinTable(PINS.heltec))
    .replaceAll('{{PINS_DIY}}', pinTable(PINS.diy))
    .replaceAll('{{PINS_ADDONS}}', () => pinTable(PINS.addons))
    .replaceAll('{{BOARD}}', boardSvg)
    .replaceAll('{{BOM}}', () => bomTable(BOM))
    .replaceAll('{{BOM_ADDONS}}', () => bomTable(BOM_ADDONS))
    .replaceAll('{{BOM_SIGN}}', () => bomTable(BOM_SIGN))
    .replaceAll('{{COMPUTE}}', computeTable)
    .replaceAll('{{POWER_CHAIN}}', powerTable())
    .replaceAll('{{REPO}}', `https://github.com/${CONFIG.repo}`), lang);
}
