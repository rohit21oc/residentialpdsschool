/**
 * Measures a production build in dist/ (run `npm run build` first):
 *   node scripts/measure-bundle.mjs [distDir] [--json] [--budget]
 * Reports what the browser must download BEFORE the first screen can render (the entry chunk plus everything it
 * imports statically), and the size of each priority page's own code. These are byte counts, not timings.
 * With --budget it exits non-zero if the initial JS grows past the limits below, so a regression is caught in CI.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const args = process.argv.slice(2);
const dist = path.resolve(args.find((a) => !a.startsWith('--')) || 'dist');
const asJson = args.includes('--json');
const enforce = args.includes('--budget');

// Limits for the JS a visitor downloads up front (kB, gzip). Set just above the measured result of the
// optimised build so growth is noticed; raise deliberately, with a reason, when a feature truly needs it.
const BUDGET = { initialJsGzipKb: 160, entryChunkGzipKb: 90 };

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const hrefs = (re) => [...html.matchAll(re)].map((m) => m[1]);
const entries = [...hrefs(/<script[^>]+type="module"[^>]+src="([^"]+\.js)"/g), ...hrefs(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g)];
const css = hrefs(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g);

const read = (rel) => fs.readFileSync(path.join(dist, rel.replace(/^\//, '')));
const size = (rel) => { const b = read(rel); return { raw: b.length, gzip: zlib.gzipSync(b, { level: 6 }).length }; };

const seen = new Set();
const staticImports = (rel) => {
  const dir = path.posix.dirname(rel);
  const src = read(rel).toString('utf8');
  const out = [];
  // static `import ... from "./x.js"` and `import "./x.js"`; dynamic import("...") is deliberately not matched
  for (const m of src.matchAll(/(?:^|[;}\s])(?:import|export)\s*(?:[^"'`()]*?from\s*)?["'](\.[^"']+\.js)["']/g)) out.push(path.posix.join(dir, m[1]));
  return out;
};
const walk = (rel) => {
  if (seen.has(rel) || !fs.existsSync(path.join(dist, rel))) return;
  seen.add(rel);
  staticImports(rel).forEach(walk);
};
entries.forEach(walk);

const initial = [...seen].map((f) => ({ file: path.posix.basename(f), ...size(f) })).sort((a, b) => b.raw - a.raw);
const sum = (xs, k) => xs.reduce((s, x) => s + x[k], 0);
const cssSize = css.map((f) => size(f));

const assets = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.js'));
const all = assets.map((f) => ({ file: f, ...size(`/assets/${f}`) }));
const pick = (prefix) => all.filter((x) => x.file.startsWith(prefix + '-')).sort((a, b) => b.raw - a.raw)[0];
const pages = ['DashboardView', 'StudentsView', 'AttendanceView', 'FeesView', 'HomeworkView', 'ReportsView'].map((p) => ({ page: p, ...(pick(p) || { raw: 0, gzip: 0, file: '(not found)' }) }));
const entryChunk = initial.find((x) => x.file.startsWith('index-')) || initial[0];

const result = {
  jsChunks: all.length,
  totalJsKb: +(sum(all, 'raw') / 1024).toFixed(1),
  totalJsGzipKb: +(sum(all, 'gzip') / 1024).toFixed(1),
  initialJs: initial.map((x) => ({ file: x.file, kb: +(x.raw / 1024).toFixed(1), gzipKb: +(x.gzip / 1024).toFixed(1) })),
  initialJsKb: +(sum(initial, 'raw') / 1024).toFixed(1),
  initialJsGzipKb: +(sum(initial, 'gzip') / 1024).toFixed(1),
  entryChunkGzipKb: +(entryChunk.gzip / 1024).toFixed(1),
  initialCssKb: +(sum(cssSize, 'raw') / 1024).toFixed(1),
  initialCssGzipKb: +(sum(cssSize, 'gzip') / 1024).toFixed(1),
  pages: pages.map((p) => ({ page: p.page, kb: +(p.raw / 1024).toFixed(1), gzipKb: +(p.gzip / 1024).toFixed(1) })),
};

if (asJson) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`Initial JS (entry + static imports), downloaded before the first screen:`);
  result.initialJs.forEach((x) => console.log(`  ${x.file.padEnd(46)} ${String(x.kb).padStart(8)} kB   gzip ${String(x.gzipKb).padStart(7)} kB`));
  console.log(`  ${'TOTAL'.padEnd(46)} ${String(result.initialJsKb).padStart(8)} kB   gzip ${String(result.initialJsGzipKb).padStart(7)} kB`);
  console.log(`Initial CSS: ${result.initialCssKb} kB (gzip ${result.initialCssGzipKb} kB)`);
  console.log(`\nPriority pages (own chunk, downloaded when the page opens):`);
  result.pages.forEach((p) => console.log(`  ${p.page.padEnd(22)} ${String(p.kb).padStart(8)} kB   gzip ${String(p.gzipKb).padStart(7)} kB`));
  console.log(`\nAll JS: ${result.jsChunks} chunks, ${result.totalJsKb} kB (gzip ${result.totalJsGzipKb} kB)`);
}
if (enforce) {
  const bad = [];
  if (result.initialJsGzipKb > BUDGET.initialJsGzipKb) bad.push(`initial JS ${result.initialJsGzipKb} kB gzip > ${BUDGET.initialJsGzipKb}`);
  if (result.entryChunkGzipKb > BUDGET.entryChunkGzipKb) bad.push(`entry chunk ${result.entryChunkGzipKb} kB gzip > ${BUDGET.entryChunkGzipKb}`);
  if (bad.length) { console.error('\nBUNDLE BUDGET EXCEEDED: ' + bad.join('; ')); process.exit(1); }
  console.log('\nBundle budget OK');
}
