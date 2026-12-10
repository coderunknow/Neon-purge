'use strict';

// Absorb double-precision subtraction residue without erasing real 0.1 ms ticks.
const TIE_TOLERANCE = 1e-9;

function normalizeDifference(value) {
  if (!Number.isFinite(value)) throw new Error('paired differences must be finite numbers');
  return Math.abs(value) <= TIE_TOLERANCE ? 0 : value;
}

function lowerBinomialTail(n, k) {
  if (k < 0) return 0;
  if (2 * k >= n) return 0.5;

  let logProbability = -n * Math.LN2;
  for (let i = 1; i <= k; i++) {
    logProbability += Math.log(n - k + i) - Math.log(i);
  }

  let term = Math.exp(logProbability);
  let sum = term;
  for (let i = k; i > 0; i--) {
    term *= i / (n - i + 1);
    sum += term;
  }
  return sum;
}

function signTestP(differences) {
  const signs = differences.map(normalizeDifference).filter((value) => value !== 0);
  if (!signs.length) return 1;
  const positive = signs.filter((value) => value > 0).length;
  if (Math.abs(2 * positive - signs.length) <= 1) return 1;
  const tail = Math.min(positive, signs.length - positive);
  return Math.min(1, 2 * lowerBinomialTail(signs.length, tail));
}

module.exports = { TIE_TOLERANCE, normalizeDifference, signTestP };
