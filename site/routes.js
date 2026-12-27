// Page addresses: /<lang>/<slug>. Used by the site and by tools/pages.mjs, which writes one HTML file per address.
export const LANG_CODES = ['en', 'cs', 'pl'];
export const SLUGS = {
  home: { en: '', cs: '', pl: '' },
  demo: { en: 'blackout', cs: 'blackout', pl: 'blackout' },
  hardware: { en: 'hardware', cs: 'hardware', pl: 'sprzet' },
  solar: { en: 'solar', cs: 'solar', pl: 'solar' },
  access: { en: 'accessibility', cs: 'pristupnost', pl: 'dostepnosc' },
  faq: { en: 'faq', cs: 'faq', pl: 'faq' },
  form: { en: 'form', cs: 'formular', pl: 'formularz' },
  firmware: { en: 'firmware', cs: 'firmware', pl: 'firmware' },
  security: { en: 'security', cs: 'bezpecnost', pl: 'bezpieczenstwo' },
  crisis: { en: '72-hours-blackout', cs: '72-hodin-blackout', pl: '72-godziny-blackout' },
  about: { en: 'about', cs: 'o-projektu', pl: 'o-projekcie' },
};
export const ROUTES = Object.keys(SLUGS);
// Left out of the top menu; linked from the footer, site search and sitemap.
export const HIDDEN = ['crisis'];

export const href = (page, lang, anchor) => `/${lang}/${SLUGS[page][lang]}${anchor ? '#' + anchor : ''}`;

// Old tabs merged into other pages: Lab lives under Solar, Open hardware under Hardware, Releases, Verify and Build under Firmware.
const MOVED = { releases: ['firmware', 'releases'], lab: ['solar', 'lab'], openhw: ['hardware', ''], verify: ['firmware', 'verify'], build: ['firmware', 'build'] };
// Published addresses of merged pages. They keep working: tools/pages.mjs still writes a file for each one.
export const OLD_SLUGS = {
  releases: { en: 'releases', cs: 'vydani', pl: 'wydania' },
  verify: { en: 'verify', cs: 'overeni', pl: 'weryfikacja' },
  build: { en: 'build', cs: 'sestaveni-fw', pl: 'kompilacja' },
};

// An address can contain anything, also the name of something every object has ("constructor").
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

// Accepts a page key (old "#/demo" links) or a slug in any language.
function findPage(name) {
  if (!name) return { page: 'home' };
  name = Object.keys(OLD_SLUGS).find((k) => Object.values(OLD_SLUGS[k]).includes(name)) || name;
  const moved = own(MOVED, name);
  if (moved) return { page: moved[0], anchor: moved[1] };
  if (own(SLUGS, name)) return { page: name };
  const page = ROUTES.find((r) => Object.values(SLUGS[r]).includes(name));
  return { page: page || 'home' };
}

// The wiring section moved from the Q&A page to Hardware.
const movedAnchor = (page, anchor) => (page === 'faq' && anchor === 'wiring' ? { page: 'hardware', anchor: 'pins' } : { page, anchor });

// "#/page#anchor" -> { page, anchor }, or null when the hash is an ordinary anchor.
export function parseOldHash(hash) {
  if (!hash.startsWith('#/')) return null;
  const [name, anchor] = hash.slice(2).split('#');
  const f = findPage(name);
  return movedAnchor(f.page, anchor || f.anchor || '');
}

// Current address -> { lang (null when the address has none), page, anchor }.
export function parseLocation({ pathname, hash }) {
  const parts = pathname.replace(/\.html$/, '').split('/').filter(Boolean);
  const lang = LANG_CODES.includes(parts[0]) ? parts.shift() : null;
  const old = parseOldHash(hash);
  if (old) return { lang, ...old };
  const f = findPage(parts[0] === 'index' ? '' : parts[0]);
  return { lang, ...movedAnchor(f.page, hash.slice(1) || f.anchor || '') };
}

// First supported browser language; Slovak readers get Czech, other languages English.
// With no browser language at all: Czech, or English for visitors coming from holdline.eu (?from=eu).
export function detectLang(languages, fromEu) {
  const codes = (languages || []).filter(Boolean).map((l) => l.slice(0, 2).toLowerCase()).map((l) => (l === 'sk' ? 'cs' : l));
  if (!codes.length) return fromEu ? 'en' : 'cs';
  return codes.find((l) => LANG_CODES.includes(l)) || 'en';
}

export const localizeLinks = (html, lang) =>
  html.replace(/href="(#\/[^"]*)"/g, (_, h) => { const { page, anchor } = parseOldHash(h); return `href="${href(page, lang, anchor)}"`; });
