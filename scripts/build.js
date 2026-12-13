// NEON PURGE — production build script
// Re-inlines the modular src/ sources into index.html, then copies the
// single-file runtime + assets to dist/ and validates the build.
//
// Usage: node scripts/build.js   (exits non-zero on any validation failure)
// CI runs this on every push to main before GitHub Pages deployment.
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const EXPECTED_VERSION = PKG.version;

let failures = 0;
function fail(msg) { failures++; console.error(`  FAIL ${msg}`); }
function ok(msg) { console.log(`  ok   ${msg}`); }

console.log(`NEON PURGE production build v${EXPECTED_VERSION}`);

// ---------------------------------------------------------------------------
// 0. Assemble: regenerate index.html from the ordered src/ modules so the
//    built artifact always reflects the modular source. The assembly is
//    byte-for-byte, so this is a no-op when src/ and index.html are in sync.
// ---------------------------------------------------------------------------
const { assemble } = require('./lib/assemble');
try {
  assemble();
  ok('assembled src/ modules into index.html');
} catch (e) {
  fail(`assemble src/ modules: ${e.message}`);
}

// ---------------------------------------------------------------------------
// 1. Version consistency: package.json version == runtime GAME_VERSION
// ---------------------------------------------------------------------------
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const versionMatch = html.match(/const GAME_VERSION='([^']+)'/);
if (!versionMatch) {
  fail('runtime GAME_VERSION missing from index.html');
} else if (versionMatch[1] !== EXPECTED_VERSION) {
  fail(`version mismatch: package.json=${EXPECTED_VERSION} index.html GAME_VERSION=${versionMatch[1]}`);
} else {
  ok(`runtime version ${versionMatch[1]} matches package.json`);
}

// ---------------------------------------------------------------------------
// 2. Clean output directory
// ---------------------------------------------------------------------------
if (fs.existsSync(DIST)) fs.rmSync(DIST, { recursive: true });
fs.mkdirSync(DIST, { recursive: true });

// ---------------------------------------------------------------------------
// 3. Copy runtime + assets
// ---------------------------------------------------------------------------
const distIndex = path.join(DIST, 'index.html');
fs.copyFileSync(path.join(ROOT, 'index.html'), distIndex);
const assetsDir = path.join(ROOT, 'Assets');
if (!fs.existsSync(assetsDir)) { fail('Assets/ directory missing'); process.exit(1); }
cpRecursive(assetsDir, path.join(DIST, 'Assets'));
ok('copied index.html + Assets/ to dist/');

// ---------------------------------------------------------------------------
// 4. Minify only the production game-script body. Keep the wrapper byte-exact:
//    loaders and the shared test harness use it to identify the runtime block.
//    Source modules and root index.html remain readable and assemble byte-for-byte.
// ---------------------------------------------------------------------------
try {
  const htmlBefore = fs.readFileSync(distIndex, 'utf8');
  const gameOpen = '<script>(() => {';
  const gameClose = '})();</script>';
  const openAt = htmlBefore.indexOf(gameOpen);
  const closeAt = htmlBefore.lastIndexOf(gameClose);
  if (openAt < 0 || closeAt <= openAt) throw new Error('game-script wrapper markers are missing or out of order');
  const bodyStart = openAt + gameOpen.length;
  const body = htmlBefore.slice(bodyStart, closeAt);
  const { minify_sync: minifySync } = require('terser');
  const minified = minifySync(body, {
    ecma: 2022,
    compress: { passes: 2 },
    mangle: false,
    format: { comments: false },
  });
  if (!minified || typeof minified.code !== 'string' || !minified.code) throw new Error('Terser returned no game code');
  const htmlAfter = htmlBefore.slice(0, bodyStart) + minified.code + htmlBefore.slice(closeAt);
  const beforeBytes = Buffer.byteLength(htmlBefore);
  const afterBytes = Buffer.byteLength(htmlAfter);
  if (afterBytes >= beforeBytes) throw new Error(`minifier did not reduce production bundle (${beforeBytes} → ${afterBytes} bytes)`);
  fs.writeFileSync(distIndex, htmlAfter);
  const pct = ((beforeBytes - afterBytes) / beforeBytes * 100).toFixed(1);
  ok(`minified production game bundle: ${beforeBytes} → ${afterBytes} bytes (−${pct}%)`);
} catch (e) {
  fail(`minify production game bundle: ${e.message}`);
}

// ---------------------------------------------------------------------------
// 5. Validate: every Assets/ reference in dist/index.html exists on disk
// ---------------------------------------------------------------------------
const distHtml = fs.readFileSync(distIndex, 'utf8');
const assetRefs = [...new Set([...distHtml.matchAll(/(["'`])(Assets\/[^"'`\r\n]+)\1/g)].map((m) => m[2]))];
let missing = 0;
for (const ref of assetRefs) {
  if (!fs.existsSync(path.join(DIST, ref))) { fail(`missing asset: ${ref}`); missing++; }
}
if (missing === 0) ok(`${assetRefs.length} asset reference(s) validated`);

// ---------------------------------------------------------------------------
// 6. Validate: no banned leftovers in the production build
// ---------------------------------------------------------------------------
const banned = [
  [/cdn-cgi/, 'Cloudflare /cdn-cgi beacon'],
  [/index\.zip/, 'committed index.zip reference'],
  [/GAME_VERSION='0\.0\.0'/, 'placeholder version'],
];
for (const [re, name] of banned) {
  if (re.test(distHtml)) fail(`banned leftover: ${name}`);
  else ok(`no banned leftover: ${name}`);
}

// ---------------------------------------------------------------------------
// 7. GitHub Pages helper
// ---------------------------------------------------------------------------
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
ok('wrote dist/.nojekyll');

// ---------------------------------------------------------------------------
// 8. Lint-ish: inline scripts must compile
// ---------------------------------------------------------------------------
const { Script } = require('node:vm');
const scripts = [...distHtml.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
let allCompile = true;
scripts.forEach((code, i) => {
  try { new Script(code, { filename: `dist/index.html#script-${i}` }); }
  catch (e) { allCompile = false; fail(`inline script #${i} compiles: ${e.message}`); }
});
if (allCompile) ok(`${scripts.length} inline script block(s) compile`);

// ---------------------------------------------------------------------------
console.log(`\n${failures === 0 ? 'BUILD OK' : 'BUILD FAILED'}${failures ? ` — ${failures} error(s)` : ''}`);
process.exit(failures ? 1 : 0);

function cpRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name), d = path.join(dest, entry.name);
    if (entry.isDirectory()) cpRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

