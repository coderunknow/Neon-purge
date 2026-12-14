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

// ---------------------------------------------------------------------------
// 12. Every workflow script call must exist in package.json.
//     (CI was red for hours because workflows referenced scripts/flags that did
//     not exist; this check makes that class of failure impossible to merge.)
// ---------------------------------------------------------------------------
const pkgScripts = Object.keys(pkg.scripts || {});
let workflowProblems = 0;
for (const rel of ['.github/workflows/ci.yml', '.github/workflows/pages.yml']) {
  const workflowPath = path.join(ROOT, rel);
  if (!fs.existsSync(workflowPath)) { fail(`${rel} missing`); workflowProblems++; continue; }
  const text = fs.readFileSync(workflowPath, 'utf8');
  for (const m of text.matchAll(/npm run ([\w:.-]+)/g)) {
    if (!pkgScripts.includes(m[1])) { fail(`${rel} calls missing npm script "${m[1]}"`); workflowProblems++; }
  }
  if (/--audit=moderate/.test(text)) { fail(`${rel} uses the non-existent --audit=moderate flag`); workflowProblems++; }
  if (/DEBUG:\s*pw:/.test(text)) { fail(`${rel} leaves Playwright DEBUG env enabled`); workflowProblems++; }
  if (!/concurrency:/.test(text)) { fail(`${rel} has no concurrency group (superseded runs will pile up)`); workflowProblems++; }
}
// Single Node version across workflows (two versions previously caused the E2E
// jobs to behave differently from the unit-test job).
const nodeVersions = new Set();
for (const rel of ['.github/workflows/ci.yml', '.github/workflows/pages.yml']) {
  const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  for (const m of text.matchAll(/node-version:\s*'([^']+)'/g)) nodeVersions.add(m[1]);
}
if (nodeVersions.size > 1) fail(`workflows disagree on Node version: ${[...nodeVersions].join(', ')}`);
else ok(`workflows share one Node version (${[...nodeVersions][0] || 'from env'})`);
if (workflowProblems === 0) ok('workflow script calls and flags are all valid');

// ---------------------------------------------------------------------------
// 13. The Playwright E2E harness must be loadable. package.json once omitted
//     @playwright/test, so every E2E job died instantly with MODULE_NOT_FOUND.
// ---------------------------------------------------------------------------
if (!pkg.devDependencies || !pkg.devDependencies['@playwright/test']) {
  fail('@playwright/test is not a declared devDependency — Playwright E2E cannot run');
} else ok('@playwright/test is declared');
try {
  require.resolve('@playwright/test', { paths: [ROOT] });
  ok('@playwright/test resolves from node_modules');
} catch (_) {
  fail('@playwright/test does not resolve — run npm ci');
}

// ---------------------------------------------------------------------------
// 14. Documentation must not advertise test counts that differ from reality.
//     (README/CHANGELOG/ROADMAP had drifted to 17 and 33 while 41 ran.)
//
//     The two real suites are the jsdom suite (test/neon-purge.js) and the
//     dependency-free smoke checks (tests/smoke.mjs). Any documented count must
//     be one of those two numbers.
function countUnitTests() {
  const text = fs.readFileSync(path.join(ROOT, 'test/neon-purge.js'), 'utf8');
  return [...text.matchAll(/^test\(/gm)].length;
}
function countSmokeChecks() {
  const text = fs.readFileSync(path.join(ROOT, 'tests/smoke.mjs'), 'utf8');
  // Counted as: literal pass('…') calls + one per entry in the `banned`
  // patterns loop. Keep this in sync with tests/smoke.mjs when adding checks.
  const literal = [...text.matchAll(/\bpass\((['"`])/g)].length;
  const bannedLoop = /for \(const \{ pattern, name \} of banned\)/.test(text) ? 2 : 0; // 2 patterns
  // The zero-handler fallback is a fail(), not a pass(), so it never counts:
  // the printed total (9) is exactly literal pass() calls (7) + 2 banned-loop
  // checks, and it cannot drift with the file contents.
  return literal + bannedLoop;
}
// ---------------------------------------------------------------------------
// 15. Deployment gate: the Pages workflow must not be able to publish a commit
//     whose CI is red. A workflow_dispatch used to skip every CI check (it only
//     printed a message) and the local gate list omitted lint and E2E, so a
//     maintainer could deploy a failing main. Both workflows must also stay
//     valid YAML — an unquoted `: ` inside a `run:` value makes GitHub reject the
//     whole workflow and no jobs ever start.
// ---------------------------------------------------------------------------
function checkWorkflowYamlAndDeployGate() {
  const problems = [];
  // js-yaml is a pinned devDependency (see package.json), so the parse check is
  // not optional: without it a malformed workflow would only fail on GitHub,
  // where no job starts at all.
  const yaml = require('js-yaml');
  const files = ['.github/workflows/ci.yml', '.github/workflows/pages.yml'];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    try {
      yaml.load(text);
    } catch (e) {
      problems.push(`${rel} is not valid YAML: ${e.message.split('\n')[0]}`);
      continue;
    }
    // A plain `run: some command: with a colon` is invalid YAML. Block scalars
    // (run: | / >) and quoted values are fine.
    const lines = text.split('\n');
    lines.forEach((line, i) => {
      const m = line.match(/^\s*run:\s*(.+)$/);
      if (!m) return;
      const v = m[1].trim();
      if (/^[|>]/.test(v) || /^['"]/.test(v)) return;
      if (/:\s/.test(v)) problems.push(`${rel}:${i + 1} has an unquoted ": " in run: (invalid YAML)`);
    });
  }

  const pages = fs.readFileSync(path.join(ROOT, '.github/workflows/pages.yml'), 'utf8');
  // Manual dispatch must verify CI for the exact commit, not just print a note.
  if (!/workflow_dispatch/.test(pages)) problems.push('pages.yml lost its workflow_dispatch trigger');
  const dispatchIdx = pages.indexOf("if: ${{ github.event_name == 'workflow_dispatch' }}");
  if (dispatchIdx === -1) {
    problems.push('pages.yml has no workflow_dispatch-specific gate step');
  } else {
    const block = pages.slice(dispatchIdx, dispatchIdx + 2500);
    if (!/check-runs|conclusion|gh api/.test(block)) {
      problems.push('pages.yml manual dispatch does not verify CI status for the commit');
    }
  }
  // The deploy must check out the commit CI actually validated.
  if (!/ref:\s*\$\{\{\s*github\.event\.workflow_run\.head_sha/.test(pages)) {
    problems.push('pages.yml does not check out workflow_run.head_sha (could deploy an unvalidated commit)');
  }
  // The deploy must ask the API whether Pages is enabled, instead of surfacing
  // an opaque deploy-pages 404.
  if (!/repos\/\$\{\{ github\.repository \}\}\/pages/.test(pages)) problems.push('pages.yml has no Pages-enabled preflight');
  // Owner decision: Pages is off while Vercel serves production. A workflow that
  // is permanently red is one nobody reads, so "Pages disabled" must SKIP the
  // deploy job (a notice) rather than fail the run — and it must stay that way.
  if (/::error title=GitHub Pages is not enabled/.test(pages)) {
    problems.push('pages.yml fails the run when Pages is disabled; it must skip the deploy job instead');
  }
  if (!/needs\.gate\.outputs\.pages\s*==\s*'true'/.test(pages)) {
    problems.push('pages.yml deploy job is not gated on the Pages-enabled check (it cannot be skipped when Pages is off)');
  }
  if (!/enabled=false/.test(pages)) {
    problems.push('pages.yml does not record the disabled case as a skip');
  }
  // The local gate list must include lint (it was missing on the manual path).
  if (!/npm run lint/.test(pages)) problems.push('pages.yml does not run npm run lint before deploying');
  // A manual dispatch must be restricted to main. docs/PAGES_RECOVERY.md says no
  // other branch may deploy, but a bare `event_name == 'workflow_dispatch'`
  // condition accepts whatever branch the user selected.
  if (!/github\.ref\s*==\s*'refs\/heads\/main'/.test(pages)) {
    problems.push("pages.yml manual dispatch is not restricted to refs/heads/main");
  }
  // Checkout must not use the mutable github.ref - it can advance past the SHA
  // the gate validated.
  if (/ref:\s*\$\{\{[^}]*\|\|\s*github\.ref\s*\}\}/.test(pages)) {
    problems.push('pages.yml checks out github.ref (mutable) instead of the validated SHA');
  }
  // The post-deploy asset probe must not truncate filenames at spaces nor match
  // prose/comments: assert it extracts quoted paths rather than `Assets/[^" ]*`.
  if (/grep -o 'Assets\//.test(pages)) {
    problems.push('pages.yml asset probe uses the space-truncating Assets/[^" ]* pattern');
  }
  return problems;
}
// ---------------------------------------------------------------------------
// Localized accessible-name guard.
//
// Static markup carries data-aria-key instead of a hard-coded English aria-label.
// A key that is missing from either LANG table silently falls back to English via
// L(), so the Vietnamese UI degrades invisibly and no runtime test notices. This
// check makes that class of regression a lint failure.
// ---------------------------------------------------------------------------
function checkLocalizedAriaLabels() {
  const problems = [];
  const langBlock = html.match(/const LANG=\{([\s\S]*?)\n\};/);
  if (!langBlock) return ['LANG table missing from index.html'];
  const enBlock = langBlock[1].match(/en:\{([\s\S]*?)\n  \},/);
  const viBlock = langBlock[1].match(/vi:\{([\s\S]*?)\n  \}/);
  if (!enBlock || !viBlock) return ['LANG.en or LANG.vi block not found in index.html'];
  const keysOf = (body) => new Set([...body.matchAll(/([A-Za-z_][\w]*)\s*:/g)].map((m) => m[1]));
  const enKeys = keysOf(enBlock[1]);
  const viKeys = keysOf(viBlock[1]);
  const tagged = [...html.matchAll(/data-aria-key=["']([^"']+)["']/g)].map((m) => m[1]);
  if (tagged.length === 0) return ['no data-aria-key attributes in the markup'];
  const unknown = [...new Set(tagged)].filter((k) => !enKeys.has(k) || !viKeys.has(k));
  if (unknown.length) problems.push(`data-aria-key(s) missing from a LANG table: ${unknown.join(', ')}`);
  // A static aria-label with no data-aria-key is an unlocalizable string: it is
  // rendered to a Vietnamese screen-reader user in English forever.
  const untagged = [...html.matchAll(/aria-label=["']([^"']+)["'](?![^>]*data-aria-key)/g)]
    .map((m) => m[1])
    // Labels written by JS at runtime carry no static data-aria-key by design.
    .filter((label) => !/^\$\{|aria:/i.test(label));
  const markupUntagged = untagged.filter((label) => {
    // Keep only labels that appear on an element in the static document, not
    // inside the game script (where JS assigns them per locale).
    const at = html.indexOf(`aria-label="${label}"`);
    if (at < 0) return false;
    const scriptStart = html.indexOf('<script>(() => {');
    return at < scriptStart;
  });
  if (markupUntagged.length) {
    problems.push(`static aria-label without data-aria-key: ${[...new Set(markupUntagged)].join(' | ')}`);
  }
  return problems;
}
const ARIA_PROBLEMS = checkLocalizedAriaLabels();
if (ARIA_PROBLEMS.length) ARIA_PROBLEMS.forEach(fail);
else ok('every static accessible name is localized through a LANG key');

const DEPLOY_PROBLEMS = checkWorkflowYamlAndDeployGate();
const UNIT_TESTS = countUnitTests();
const SMOKE_CHECKS = countSmokeChecks();
const docFiles = ['README.md', 'CHANGELOG.md', 'ROADMAP.md', 'CONTRIBUTING.md', 'docs/TESTING.md'];
// Counts next to "checks" / "suite" phrasing only; other integers in the docs
// (viewport sizes, frame budgets) are unrelated.
// Also matches the qualified form "77 unit checks" / "9 smoke checks"; the
// unqualified pattern alone let a stale "77 unit checks" line pass lint.
const countPattern = /(\d+)\s*(?:\/\1\s*)?(?:unit\s+|smoke\s+)?checks?\b|\((\d+)\)|(\d+)\/(\d+) passing/g;
let docProblems = 0;
for (const rel of docFiles) {
  const docPath = path.join(ROOT, rel);
  if (!fs.existsSync(docPath)) continue;
  // Released CHANGELOG sections are historical record: the count printed there
  // was true for that release. Only the living docs and [Unreleased] are checked.
  const text = rel === 'CHANGELOG.md'
    ? fs.readFileSync(docPath, 'utf8').split(/^## \[v/m)[0]
    : fs.readFileSync(docPath, 'utf8');
  for (const m of text.matchAll(countPattern)) {
    const n = Number(m[1] || m[2] || m[3]);
    if (!Number.isFinite(n)) continue;
    if (n !== UNIT_TESTS && n !== SMOKE_CHECKS) {
      fail(`${rel} documents "${n} checks" but the suites have ${UNIT_TESTS} unit / ${SMOKE_CHECKS} smoke`);
      docProblems++;
    }
  }
}
if (docProblems === 0) ok(`documented test counts match reality (${UNIT_TESTS} unit / ${SMOKE_CHECKS} smoke)`);

if (DEPLOY_PROBLEMS.length === 0) {
  ok('workflows are valid YAML and the Pages deploy is gated on a green CI run');
} else {
  for (const p of DEPLOY_PROBLEMS) fail(p);
}

console.log(`\n${failures === 0 ? 'LINT CLEAN' : `LINT FAILED — ${failures} issue(s)`}`);
process.exit(failures ? 1 : 0);
