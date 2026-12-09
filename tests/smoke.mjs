#!/usr/bin/env node
/**
 * NEON PURGE — dependency-free smoke checks.
 *
 * Run with:  node tests/smoke.mjs
 *
 * The game is a single-file HTML app with no build step, so the highest-value
 * automated checks are structural regressions that are easy to introduce and
 * silent to discover manually:
 *
 *   1. index.html exists and is a well-formed HTML document shell.
 *   2. Every inline <script> block compiles (no syntax errors).
 *   3. Every local asset referenced from the code exists on disk.
 *   4. Every id passed to getElementById('…') exists in the document
 *      (or is created dynamically) — renaming a DOM node silently breaks
 *      whole features in this codebase.
 *   5. Every window.<fn>(…) used by an inline on* attribute is actually
 *      assigned in the code.
 *   6. Known-bad leftovers never come back (e.g. the captured Cloudflare
 *      challenge beacon).
 *
 * Exit code 0 = all checks pass; 1 = at least one failure.
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'index.html');

let failures = 0;
let checks = 0;

function pass(name) {
  checks++;
  console.log(`  ok   ${name}`);
}

function fail(name, detail) {
  checks++;
  failures++;
  console.error(`  FAIL ${name}`);
  if (detail) console.error(`       ${detail}`);
}

function section(title) {
  console.log(`\n${title}`);
}

// ---------------------------------------------------------------------------
section('document shell');
// ---------------------------------------------------------------------------
if (!fs.existsSync(htmlPath)) {
  fail('index.html exists', `${htmlPath} not found`);
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
const html = fs.readFileSync(htmlPath, 'utf8');

/^<!DOCTYPE html>/i.test(html)
  ? pass('starts with <!DOCTYPE html>')
  : fail('starts with <!DOCTYPE html>', 'missing or misplaced doctype');

/<html[^>]*\blang=/.test(html)
  ? pass('<html> declares lang')
  : fail('<html> declares lang');

const titleMatch = html.match(/<title>([^<]*)<\/title>/i);
titleMatch && titleMatch[1].trim()
  ? pass(`<title> present ("${titleMatch[1].trim()}")`)
  : fail('<title> present');

// ---------------------------------------------------------------------------
section('inline scripts compile');
// ---------------------------------------------------------------------------
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
if (scripts.length === 0) {
  fail('inline scripts found', 'expected at least one inline <script>');
} else {
  let allCompile = true;
  scripts.forEach((code, i) => {
    try {
      // Compile without executing.
      new vm.Script(code, { filename: `index.html#inline-script-${i}` });
    } catch (e) {
      allCompile = false;
      fail(`inline script #${i} compiles`, e.message);
    }
  });
  if (allCompile) pass(`${scripts.length} inline script block(s) compile`);
}
const js = scripts.join('\n');

// ---------------------------------------------------------------------------
section('local asset references');
// ---------------------------------------------------------------------------
const assetRefs = new Set(
  [...html.matchAll(/['\"`](Assets\/[^'\"`\n]+)['\"`]/g)].map((m) => m[1])
);
if (assetRefs.size === 0) {
  fail('asset references found', 'expected references into Assets/');
} else {
  let allExist = true;
  for (const ref of [...assetRefs].sort()) {
    if (!fs.existsSync(path.join(root, ref))) {
      allExist = false;
      fail(`asset exists: ${ref}`, 'referenced from index.html but missing on disk');
    }
  }
  if (allExist) pass(`${assetRefs.size} referenced asset(s) exist on disk`);
}

// ---------------------------------------------------------------------------
section('DOM id cross-check');
// ---------------------------------------------------------------------------
const idsUsed = new Set(
  [...html.matchAll(/getElementById\(\s*['\"]([^'\"]+)['\"]\s*\)/g)].map((m) => m[1])
);
const idsDefined = new Set([...html.matchAll(/\bid=[\"']([^\"']+)[\"']/g)].map((m) => m[1]));
const idsDynamic = new Set([...html.matchAll(/\.id\s*=\s*['\"]([^'\"]+)['\"]/g)].map((m) => m[1]));
if (idsUsed.size === 0) {
  fail('getElementById references found', 'expected at least one literal id lookup');
} else {
  let allPresent = true;
  for (const id of [...idsUsed].sort()) {
    if (!idsDefined.has(id) && !idsDynamic.has(id)) {
      allPresent = false;
      fail(`id "${id}" exists`, 'used via getElementById but never defined in the document');
    }
  }
  if (allPresent) pass(`${idsUsed.size} getElementById id(s) exist in the document`);
}

// ---------------------------------------------------------------------------
section('inline event handlers');
// ---------------------------------------------------------------------------
const handlerFns = new Set(
  [...html.matchAll(/\bon\w+\s*=["'][^"']*window\.([A-Za-z_$][\w$]*)\s*\(/g)].map((m) => m[1])
);
if (handlerFns.size === 0) {
  // This bundle does have inline handlers, so this branch cannot pass today.
  // It must not call pass() anyway: the check count is asserted against the
  // documentation, and a conditional pass() would make the printed total vary
  // with the file contents. fail() is correct here — zero handlers means the
  // regex no longer matches and the check has become vacuous.
  fail('inline handler scan', 'no on*=... window.* handlers found — the scan is vacuous');
} else {
  let allAssigned = true;
  for (const fn of [...handlerFns].sort()) {
    const assigned =
      new RegExp(`window\\.${fn}\\s*=`).test(js) ||
      new RegExp(`(?:function\\s+${fn}\\b|const\\s+${fn}\\s*=|let\\s+${fn}\\s*=)`).test(js);
    if (!assigned) {
      allAssigned = false;
      fail(`window.${fn} assigned`, 'referenced by an inline on* attribute but never defined');
    }
  }
  if (allAssigned) pass(`${handlerFns.size} inline handler function(s) are defined`);
}

// ---------------------------------------------------------------------------
section('banned leftovers');
// ---------------------------------------------------------------------------
const banned = [
  { pattern: /cdn-cgi/, name: 'no Cloudflare /cdn-cgi beacon' },
  { pattern: /__CF\$cv/, name: 'no captured Cloudflare challenge token' },
];
for (const { pattern, name } of banned) {
  pattern.test(html) ? fail(name, `found ${pattern}`) : pass(name);
}

// ---------------------------------------------------------------------------
console.log(`\n${checks - failures}/${checks} checks passed${failures ? ` — ${failures} FAILED` : ''}.`);
process.exit(failures ? 1 : 0);
