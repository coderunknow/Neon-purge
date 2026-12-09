// NEON PURGE — single source of truth for the runtime version check.
//
// The GitHub Actions workflows used to inline this as a `node -e '...'`
// one-liner twice (ci.yml and pages.yml). That duplicated logic had already
// drifted once and is hard to test. This script is imported by both workflows
// AND asserted by the automated suite, so the check itself is covered.
//
// Usage: node scripts/check-version.js [indexHtmlPath]
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function checkVersion(indexHtmlPath) {
  const htmlPath = indexHtmlPath || path.join(ROOT, 'index.html');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/const GAME_VERSION='([^']+)'/);
  if (!m) return { ok: false, message: 'runtime GAME_VERSION missing from index.html', pkg, runtime: null };
  if (m[1] !== pkg.version) {
    return { ok: false, message: `version mismatch: package.json=${pkg.version} index.html=${m[1]}`, pkg, runtime: m[1] };
  }
  return { ok: true, message: `version consistent: ${pkg.version}`, pkg, runtime: m[1] };
}

module.exports = { checkVersion };

if (require.main === module) {
  const res = checkVersion(process.argv[2]);
  if (!res.ok) { console.error(res.message); process.exit(1); }
  console.log(res.message);
}
