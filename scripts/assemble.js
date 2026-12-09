// NEON PURGE — re-inline src/ modules into index.html.
// `node scripts/assemble.js`       writes index.html from src/
// `node scripts/assemble.js --check`  verifies index.html is in sync (CI guard)
'use strict';
const { assemble, checkSync, MODULES, SRC_DIR } = require('./lib/assemble');
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');

function validateModules() {
  for (const name of MODULES) {
    const code = fs.readFileSync(path.join(SRC_DIR, name + '.js'), 'utf8');
    try {
      acorn.parse(code, { ecmaVersion: 2022, sourceType: 'script', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
    } catch (e) {
      console.error(`module syntax error in src/${name}.js: ${e.message}`);
      process.exit(1);
    }
  }
}

if (process.argv.includes('--check')) {
  validateModules();
  const { sync } = checkSync();
  if (sync) { console.log(`all ${MODULES.length} src/ modules parse; index.html is in sync with src/`); process.exit(0); }
  console.error('index.html is OUT OF SYNC with src/ modules — run `npm run assemble`');
  process.exit(1);
}
validateModules();
const out = assemble();
console.log(`Assembled ${MODULES.length} src/ modules into index.html (${out.length} bytes)`);
