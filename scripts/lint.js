// NEON PURGE — lightweight static lint for index.html
// Checks for common issues that are easy to introduce and silent to catch.
// Exit code 0 = clean; 1 = issues found.

'use strict';

const fs = require('fs');
const path = require('path');
const { Script } = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const HTML_PATH = path.join(ROOT, 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

let failures = 0;
function fail(msg) { failures++; console.error(`  FAIL ${msg}`); }
function ok(msg) { console.log(`  ok   ${msg}`); }

console.log(`NEON PURGE lint: ${HTML_PATH}`);

// 1. No Cloudflare beacon remnants
if (/cdn-cgi/.test(html)) fail('Cloudflare /cdn-cgi beacon found in index.html');
else ok('no Cloudflare /cdn-cgi beacon');

// 2. No captured Cloudflare challenge token
if (/__CF\$cv/.test(html)) fail('captured Cloudflare challenge token (__CF$cv) found');
else ok('no captured Cloudflare challenge token');

// 3. No committed index.zip reference
if (/index\.zip/.test(html)) fail('index.zip reference found in index.html');
else ok('no index.zip reference');

// 4. GAME_VERSION present and matches package.json
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const vm = html.match(/const GAME_VERSION='([^']+)'/);
if (!vm) fail('runtime GAME_VERSION missing');
else if (vm[1] !== pkg.version) fail(`GAME_VERSION=${vm[1]} != package.json version=${pkg.version}`);
else ok(`GAME_VERSION ${vm[1]} matches package.json`);

// 5. All inline <script> blocks compile
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
let allCompile = true;
scripts.forEach((code, i) => {
  try { new Script(code, { filename: `index.html#script-${i}` }); }
  catch (e) { allCompile = false; fail(`inline script #${i} does not compile: ${e.message}`); }
});
if (allCompile) ok(`${scripts.length} inline script block(s) compile`);

// 6. Every getElementById('...') target exists as id= in the document or is created dynamically via .id=
const idsDefined = new Set([...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]));
const idsDynamic = new Set([...html.matchAll(/\.id\s*=\s*["']([^'"]+)["']/g)].map(m => m[1]));
const idsUsed = new Set([...html.matchAll(/getElementById\(\s*["']([^"']+)["']\s*\)/g)].map(m => m[1]));
let missingIds = 0;
for (const id of [...idsUsed].sort()) {
  if (!idsDefined.has(id) && !idsDynamic.has(id)) {
    fail(`id "${id}" used via getElementById but not defined (id= or .id=) in the document`);
    missingIds++;
  }
}
if (missingIds === 0) ok(`${idsUsed.size} getElementById id(s) resolved`);

// 7. Every inline on* handler that calls window.fn(...) has window.fn defined
const js = scripts.join('\n');
const handlerFns = new Set([...html.matchAll(/\bon\w+\s*=["'][^"']*window\.([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]));
let unassigned = 0;
for (const fn of [...handlerFns].sort()) {
  const assigned = new RegExp(`window\\.${fn}\\s*=`).test(js)
    || new RegExp(`(?:function\\s+${fn}\\b|const\\s+${fn}\\s*=|let\\s+${fn}\\s*=)`).test(js);
  if (!assigned) { fail(`window.${fn} referenced by inline handler but never defined`); unassigned++; }
}
if (unassigned === 0) ok(`${handlerFns.size} inline handler function(s) defined`);

// 8. CG_ADS_ENABLED is false (ads disabled for v1.0.0)
if (/window\.CG_ADS_ENABLED\s*=\s*false/.test(html)) ok('ads disabled (CG_ADS_ENABLED=false)');
else fail('ads not disabled: CG_ADS_ENABLED is not false');

// 9. SDK script tag present (needed for CrazyGames hosting)
if (/sdk\.crazygames\.com\/crazygames-sdk-v3\.js/.test(html)) ok('CrazyGames SDK script tag present');
else fail('CrazyGames SDK script tag missing');

// 10. Every setInterval for shop reward ticker has at least one clearInterval (defensive clear-before-set + cleanup is expected)
const intervals = [...html.matchAll(/window\.__shopRewardInterval\s*=\s*setInterval/g)].length;
const clears = [...html.matchAll(/clearInterval\(window\.__shopRewardInterval\)/g)].length;
if (intervals === 0) fail('no shop reward setInterval found');
else if (clears < 1) fail(`shop reward setInterval (${intervals}x) has no clearInterval cleanup`);
else ok(`shop reward setInterval (${intervals}x) has clearInterval cleanup (${clears}x)`);

// 11. __npAdSkipTimer declared (avoid reference-before-assignment)
if (/let __cgAdSkipTimer\s*=\s*null/.test(html)) ok('__cgAdSkipTimer declared as null');
else fail('__cgAdSkipTimer not declared — risk of ReferenceError');

console.log(`\n${failures === 0 ? 'LINT CLEAN' : `LINT FAILED — ${failures} issue(s)`}`);
process.exit(failures ? 1 : 0);
