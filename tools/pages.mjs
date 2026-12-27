// Writes one complete HTML file per address (/cs/firmware -> cs/firmware.html) from site/index.html, with the page's
// text, title, description and structured data already in it, so search engines and AI crawlers can read it without JavaScript.
// Also writes start.js, 404.html, sitemap.xml, robots.txt, llms.txt and .well-known/security.txt.
// Usage: node tools/pages.mjs [site directory]. Run by .github/workflows/pages.yml before each deploy.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../site', import.meta.url));
const out = process.argv[2] || src;
const load = (f) => import(pathToFileURL(join(src, f)).href);
const { ROUTES, LANG_CODES, SLUGS, OLD_SLUGS, href, parseLocation } = await load('routes.js');
const { makeFill, navHtml, releasesHtml, esc } = await load('render.js');
const { META } = await load('content/meta.js');
const { CONFIG } = await load('config.js');
const ORIGIN = 'https://holdline.cz';
const CRISIS_CHECKED = '2026-12-24'; // when the 72-hour page was last checked against its sources
const html = await readFile(join(src, 'index.html'), 'utf8');
const releases = JSON.parse(await readFile(join(src, 'releases.json'), 'utf8'));

const swap = (s, from, to) => {
  if (typeof from === 'string' ? !s.includes(from) : !from.test(s)) throw new Error(`the page no longer contains: ${from}`);
  return s.replace(from, () => to);
};
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/\s+/g, ' ').replace(/ ([.,;:!?)])/g, '$1').trim();

const ORG = `${ORIGIN}/#project`, SITE = `${ORIGIN}/#website`, FOUNDER = `${ORIGIN}/#founder`;
function structuredData(page, lang, T, body) {
  const url = ORIGIN + href(page, lang);
  const [title, description] = META[lang][page];
  const graph = [
    {
      '@type': ['Organization', 'Project'], '@id': ORG, name: 'Holdline', url: `${ORIGIN}/`, logo: `${ORIGIN}/favicon.svg`,
      description: META[lang].home[1], email: 'founder@holdline.cz', founder: { '@id': FOUNDER }, sameAs: [`https://github.com/${CONFIG.repo}`],
    },
    { '@type': 'Person', '@id': FOUNDER, name: 'Matej Petrík', image: `${ORIGIN}/founder.jpg`, url: ORIGIN + href('about', lang), sameAs: ['https://www.linkedin.com/in/matejpetrik'] },
    { '@type': 'WebSite', '@id': SITE, name: 'Holdline', url: `${ORIGIN}/`, inLanguage: LANG_CODES, publisher: { '@id': ORG } },
    {
      '@type': page === 'about' ? 'AboutPage' : 'WebPage', '@id': `${url}#page`, url, name: title, description, inLanguage: lang,
      isPartOf: { '@id': SITE }, about: { '@id': ORG },
    },
  ];
  if (page !== 'home') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Holdline', item: ORIGIN + href('home', lang) },
        { '@type': 'ListItem', position: 2, name: T.ui.nav[page], item: url },
      ],
    });
  }
  if (page === 'crisis') {
    graph.push({
      '@type': 'Article', headline: text(body.match(/<h1[^>]*>(.*?)<\/h1>/s)[1]), description, inLanguage: lang, dateModified: CRISIS_CHECKED,
      author: { '@id': FOUNDER }, publisher: { '@id': ORG }, mainEntityOfPage: { '@id': `${url}#page` },
      citation: [...new Set([...body.matchAll(/href="(https:\/\/[^"]*gov\.(?:cz|pl)[^"]*)"/g)].map((m) => m[1]))],
    });
  }
  if (page === 'faq' || page === 'crisis') {
    const questions = [...body.matchAll(/<details class="qa"[^>]*><summary>(.*?)<\/summary><div>(.*?)<\/div><\/details>/gs)];
    if (!questions.length) throw new Error(`no questions found on ${lang}/${page}`);
    graph.push({
      '@type': 'FAQPage', '@id': `${url}#faq`, inLanguage: lang,
      mainEntity: questions.map(([, q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } })),
    });
  }
  return `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c')}</script>`;
}

// app.js would find these one after the other. Named in the page, they load beside it; the addresses have to be the ones
// that the imports use, or the browser loads them twice.
const version = html.match(/app\.js\?v=(\d+)/)[1];
for (const f of ['index.html', 'app.js', 'render.js']) {
  for (const [, v] of (await readFile(join(src, f), 'utf8')).matchAll(/\?v=(\d+)/g)) {
    if (v !== version) throw new Error(`site/${f} asks for ?v=${v}, but index.html loads app.js?v=${version}`);
  }
}
const PART_OF = { demo: 'demo.js', solar: 'lab.js' }; // as in app.js
const preloads = (page, lang) => ['config.js', 'routes.js', 'render.js', 'pins.js', 'content/meta.js', 'extras.js', `content/${lang}.js`, PART_OF[page]]
  .filter(Boolean).map((f) => `  <link rel="modulepreload" href="/${f}?v=${version}">\n`).join('');

const alternates = (page) => [
  ...LANG_CODES.map((l) => [l, ORIGIN + href(page, l)]),
  ['x-default', page === 'home' ? `${ORIGIN}/` : ORIGIN + href(page, 'en')],
];

for (const lang of LANG_CODES) {
  const T = (await load(`content/${lang}.js`)).default;
  const fill = makeFill(T, lang);
  await mkdir(join(out, lang), { recursive: true });
  for (const page of ROUTES) {
    if (!META[lang][page]) throw new Error(`site/content/meta.js has no entry for ${lang}/${page}`);
    const url = ORIGIN + href(page, lang);
    const [title, description] = META[lang][page].map(esc);
    let body = fill(T.pages[page]);
    if (page === 'firmware') body = swap(body, '<div id="rel-list"><p>…</p></div>', `<div id="rel-list">${releasesHtml(releases, T, lang)}</div>`);
    const links = alternates(page).map(([l, u]) => `\n  <link rel="alternate" hreflang="${l}" href="${u}">`).join('');
    let h = swap(html, '<html lang="en">', `<html lang="${lang}">`);
    h = swap(h, /  <script src="\/start\.js[^"]*"><\/script>\n/, ''); // these addresses are already final
    h = swap(h, /<title>.*?<\/title>/, `<title>${title}</title>`);
    h = swap(h, /<meta name="description" content="[^"]*">/, `<meta name="description" content="${description}">`);
    h = swap(h, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${title}">`);
    h = swap(h, /<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${description}">`);
    h = swap(h, `<link rel="canonical" href="${ORIGIN}/">`, `<link rel="canonical" href="${url}">${links}`);
    h = swap(h, `<meta property="og:url" content="${ORIGIN}/">`, `<meta property="og:url" content="${url}">`);
    h = swap(h, '</head>', `${preloads(page, lang)}  ${structuredData(page, lang, T, body)}\n</head>`);
    h = swap(h, '<a class="brand" href="/">', `<a class="brand" href="${href('home', lang)}">`);
    h = swap(h, /(<nav id="nav"[^>]*>)<\/nav>/, `<nav id="nav" class="nav" aria-label="Main">${navHtml(T, lang, page)}</nav>`);
    h = swap(h, /<main id="main"[^>]*>.*?<\/main>/s, `<main id="main" class="wrap" tabindex="-1" data-prerendered="${lang}/${page}">${body}</main>`);
    h = swap(h, '<div class="wrap" id="foot"></div>', `<div class="wrap" id="foot">${fill(T.ui.footer)}</div>`);
    await writeFile(join(out, lang, `${SLUGS[page][lang] || 'index'}.html`), h);
  }
  // Addresses of merged pages serve the page they moved to; the site then corrects the address bar.
  for (const old of Object.values(OLD_SLUGS)) {
    const { page } = parseLocation({ pathname: `/${lang}/${old[lang]}`, hash: '' });
    await copyFile(join(out, lang, `${SLUGS[page][lang]}.html`), join(out, lang, `${old[lang]}.html`));
  }
}
await writeFile(join(out, '404.html'), swap(html, '<link rel="canonical"', '<meta name="robots" content="noindex">\n  <link rel="canonical"'));

// "/" and 404.html hold only the list of languages, for search engines and readers without JavaScript. start.js runs in
// their <head>, before anything is painted, and opens the finished page in the visitor's language. It is routes.js plus
// the lines below, because a script that runs that early cannot be a module.
const routes = (await readFile(join(src, 'routes.js'), 'utf8')).replace(/^export /gm, '');
if (/^\s*(?:import|export)\b/m.test(routes)) throw new Error('site/routes.js must stay free of imports: start.js is built from it');
await writeFile(join(out, 'start.js'), `// Written by tools/pages.mjs from site/routes.js. Do not edit.
(() => {
${routes}
let saved = null;
try { saved = localStorage.getItem('lang'); } catch {}
const fromEu = new URLSearchParams(location.search).get('from') === 'eu';
const at = parseLocation(location);
const lang = at.lang || (LANG_CODES.includes(saved) ? saved
  : detectLang(navigator.languages?.length ? navigator.languages : [navigator.language], fromEu));
const url = href(at.page, lang, at.anchor);
// The same address again means that its page is missing: stay, or this would reload forever.
if (url.split('#')[0] !== location.pathname) {
  const root = document.documentElement;
  root.dataset.leaving = '';
  setTimeout(() => { delete root.dataset.leaving; }, 4000); // on a very slow connection, show the list after all
  location.replace(url);
}
})();
`);

const entries = ROUTES.flatMap((page) => LANG_CODES.map((l) => `  <url>\n    <loc>${ORIGIN + href(page, l)}</loc>${
  alternates(page).map(([a, u]) => `\n    <xhtml:link rel="alternate" hreflang="${a}" href="${u}"/>`).join('')}\n  </url>`));
await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`);
await writeFile(join(out, 'robots.txt'), `# Search engines and AI assistants are welcome, including for model training.
User-agent: *
Allow: /

Sitemap: ${ORIGIN}/sitemap.xml
`);

// Where to report a vulnerability (RFC 9116). The date must stay less than a year ahead, so every deploy renews it.
await mkdir(join(out, '.well-known'), { recursive: true });
await writeFile(join(out, '.well-known', 'security.txt'), `Contact: mailto:bezpecnost@holdline.cz
Expires: ${new Date(Date.now() + 364 * 86400e3).toISOString()}
Preferred-Languages: cs, sk, en
Canonical: ${ORIGIN}/.well-known/security.txt
Policy: https://github.com/${CONFIG.repo}/security/policy
`);

const list = (l) => ROUTES.map((p) => `- [${META[l][p][0].replace(/ \| Holdline$/, '')}](${ORIGIN + href(p, l)}): ${META[l][p][1]}`).join('\n');
await writeFile(join(out, 'llms.txt'), `# Holdline

> ${META.en.home[1]}

- Status: project proposal. State supply of devices is the intended model and has not been approved by any authority.
- Technology: Meshtastic firmware, LoRa radio (EU 868 MHz), ESP32-S3, E-Ink screen, solar panel and battery. Open hardware (CERN-OHL-S-2.0), firmware GPL-3.0.
- Not affiliated with the Meshtastic project or with the Czech Ministry of the Interior. The official Czech preparedness handbook is at https://www.72h.gov.cz/cs
- Founder: Matej Petrík, founder@holdline.cz
- Source code: https://github.com/${CONFIG.repo}

## English

${list('en')}

## Čeština

${list('cs')}

## Polski

${list('pl')}
`);
console.log(`${LANG_CODES.length * ROUTES.length} pages, start.js, 404.html, sitemap.xml, robots.txt, llms.txt and security.txt written to ${out}`);
