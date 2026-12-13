'use strict';

const fs = require('fs');
const path = require('path');
const { analyse } = require('./ab-stats');

function validateDirectory(directory, cwd = process.cwd()) {
  const reports = fs.readdirSync(directory)
    .filter((name) => /^run-.*\.json$/.test(name) && !name.endsWith('-stats.json'))
    .sort();
  const errors = [];
  let checked = 0;

  for (const name of reports) {
    const reportPath = path.join(directory, name);
    const record = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
    if (record.provenanceSchema !== 2) continue;

    checked++;
    const statsPath = reportPath.replace(/\.json$/, '-stats.json');
    if (!fs.existsSync(statsPath)) {
      errors.push(`${name}: missing paired-stats sidecar`);
      continue;
    }

    const expected = analyse(record);
    expected.file = path.relative(cwd, reportPath);
    const actual = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      errors.push(`${path.basename(statsPath)}: differs from analysis of ${name}`);
    }
  }

  return { checked, errors };
}

if (require.main === module) {
  const directory = process.argv[2] || path.join(__dirname, '..', 'benchmarks');
  try {
    const result = validateDirectory(path.resolve(directory));
    if (result.errors.length) {
      for (const error of result.errors) console.error('BENCHMARK ARTIFACT:', error);
      process.exitCode = 1;
    } else {
      console.log(`Benchmark artifacts consistent: ${result.checked} schema-2 report/stat pairs`);
    }
  } catch (error) {
    console.error('BENCHMARK ARTIFACT:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { validateDirectory };
