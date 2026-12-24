// Writes one HTML file per address (/cs/firmware -> cs/firmware.html) plus 404.html, from site/index.html.
// Usage: node tools/pages.mjs [site directory]. Run by .github/workflows/pages.yml before each deploy.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../site', import.meta.url));
const out = process.argv[2] || src;
const load = (f) => import(pathToFileURL(join(src, f)).href);
const { ROUTES, LANG_CODES, SLUGS, OLD_SLUGS, href, parseLocation } = await load('routes.js');
const ORIGIN = 'https://holdline.cz';
const html = await readFile(join(src, 'index.html'), 'utf8');

const swap = (s, from, to) => {
  if (!s.includes(from)) throw new Error(`site/index.html no longer contains: ${from}`);
  return s.replace(from, () => to);
};

for (const lang of LANG_CODES) {
  const T = (await load(`content/${lang}.js`)).default;
  await mkdir(join(out, lang), { recursive: true });
  for (const page of ROUTES) {
    const url = ORIGIN + href(page, lang);
    const alternates = [...LANG_CODES.map((l) => [l, ORIGIN + href(page, l)]), ...(page === 'home' ? [['x-default', ORIGIN + '/']] : [])]
      .map(([l, u]) => `\n  <link rel="alternate" hreflang="${l}" href="${u}">`).join('');
    let h = swap(html, '<html lang="en">', `<html lang="${lang}">`);
    h = swap(h, '<title>Holdline</title>', `<title>${T.ui.nav[page].replace(/&/g, '&amp;')} · Holdline</title>`);
    h = swap(h, `<link rel="canonical" href="${ORIGIN}/">`, `<link rel="canonical" href="${url}">${alternates}`);
    h = swap(h, `<meta property="og:url" content="${ORIGIN}/">`, `<meta property="og:url" content="${url}">`);
    await writeFile(join(out, lang, `${SLUGS[page][lang] || 'index'}.html`), h);
  }
  // Addresses of merged pages serve the page they moved to; the site then corrects the address bar.
  for (const old of Object.values(OLD_SLUGS)) {
    const { page } = parseLocation({ pathname: `/${lang}/${old[lang]}`, hash: '' });
    await copyFile(join(out, lang, `${SLUGS[page][lang]}.html`), join(out, lang, `${old[lang]}.html`));
  }
}
await writeFile(join(out, '404.html'), html);
console.log(`${LANG_CODES.length * ROUTES.length} pages + 404.html written to ${out}`);
