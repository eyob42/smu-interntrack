import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReportHours, HOUR_CATEGORIES } from '../services/hourCalculator.js';
import { TRACK_RULES } from '../config/trackRules.js';

function evenCategories(total) {
  // Spread `total` across the 7 categories, last one absorbs the remainder.
  const each = Math.floor((total / 7) * 100) / 100;
  const values = HOUR_CATEGORIES.map(() => each);
  values[6] = Math.round((total - each * 6) * 100) / 100;
  return Object.fromEntries(HOUR_CATEGORIES.map((k, i) => [k, values[i]]));
}

const regCats80 = evenCategories(80);
const extCats40 = evenCategories(40);

test('regular track: 8h/day math across reports', () => {
  const result = calculateReportHours({
    section: 'regular',
    reportNumber: 1,
    hoursPerDay: Array(10).fill(8),
    approvedPreviousHours: 0,
    categories: regCats80,
  });
  assert.equal(result.h1, 40);
  assert.equal(result.h2, 40);
  assert.equal(result.reportTotal, 80);
  assert.equal(result.categoryTotal, 80);
  assert.equal(result.isBalanced, true);
  assert.equal(result.expectedCumulative, TRACK_RULES.regular.cumulativeTargets[1]);
  assert.equal(result.expectedCumulative, 80);
  assert.equal(result.projectedCumulative, 80);
  assert.equal(result.deviationWarning, false);
  assert.equal(result.totalTarget, 320);
});

test('regular track: cumulative projection uses approved previous hours', () => {
  const result = calculateReportHours({
    section: 'regular',
    reportNumber: 3,
    hoursPerDay: Array(10).fill(8),
    approvedPreviousHours: 160,
    categories: regCats80,
  });
  assert.equal(result.expectedCumulative, 240);
  assert.equal(result.projectedCumulative, 240);
  assert.equal(result.deviationWarning, false);
});

test('extension track: 4h/day math and targets', () => {
  const result = calculateReportHours({
    section: 'extension',
    reportNumber: 4,
    hoursPerDay: Array(10).fill(4),
    approvedPreviousHours: 120,
    categories: extCats40,
  });
  assert.equal(result.reportTotal, 40);
  assert.equal(result.categoryTotal, 40);
  assert.equal(result.isBalanced, true);
  assert.equal(result.expectedCumulative, 160);
  assert.equal(result.projectedCumulative, 160);
  assert.equal(result.totalTarget, 160);
  assert.equal(result.deviationWarning, false);
});

test('deviation warning fires only beyond the 5h threshold', () => {
  // 5h/day x 10 days = 50h vs 40h biweekly target -> exactly +10h: warning.
  const warned = calculateReportHours({
    section: 'extension',
    reportNumber: 1,
    hoursPerDay: Array(10).fill(5),
    approvedPreviousHours: 0,
    categories: evenCategories(50),
  });
  assert.equal(warned.reportTotal, 50);
  assert.equal(warned.deviationWarning, true);

  // Exactly +5h over target is NOT a warning (strictly greater than 5).
  const atThreshold = calculateReportHours({
    section: 'extension',
    reportNumber: 1,
    hoursPerDay: [...Array(5).fill(4), ...Array(5).fill(5)], // 20 + 25 = 45
    approvedPreviousHours: 0,
    categories: evenCategories(45),
  });
  assert.equal(atThreshold.reportTotal, 45);
  assert.equal(atThreshold.deviationWarning, false);

  const regularWarned = calculateReportHours({
    section: 'regular',
    reportNumber: 2,
    hoursPerDay: [...Array(5).fill(8), ...Array(5).fill(2)], // 40 + 10 = 50 vs 80
    approvedPreviousHours: 80,
    categories: evenCategories(50),
  });
  assert.equal(regularWarned.reportTotal, 50);
  assert.equal(regularWarned.deviationWarning, true);
  assert.equal(regularWarned.projectedCumulative, 130);
});

test('category total must equal h1 + h2', () => {
  const unbalanced = calculateReportHours({
    section: 'regular',
    reportNumber: 1,
    hoursPerDay: Array(10).fill(8),
    approvedPreviousHours: 0,
    categories: evenCategories(79),
  });
  assert.equal(unbalanced.isBalanced, false);
  assert.equal(unbalanced.categoryTotal, 79);
  assert.equal(unbalanced.reportTotal, 80);

  // Tolerance: sub-cent rounding noise still balances.
  const noisy = evenCategories(80);
  noisy.misc_hrs = Math.round((noisy.misc_hrs - 0.0005) * 10000) / 10000;
  const tolerated = calculateReportHours({
    section: 'regular',
    reportNumber: 1,
    hoursPerDay: Array(10).fill(8),
    approvedPreviousHours: 0,
    categories: noisy,
  });
  assert.equal(tolerated.isBalanced, true);
});

test('invalid inputs throw', () => {
  assert.throws(() =>
    calculateReportHours({
      section: 'honors',
      reportNumber: 1,
      hoursPerDay: Array(10).fill(8),
      approvedPreviousHours: 0,
      categories: regCats80,
    })
  );
  assert.throws(() =>
    calculateReportHours({
      section: 'regular',
      reportNumber: 5,
      hoursPerDay: Array(10).fill(8),
      approvedPreviousHours: 0,
      categories: regCats80,
    })
  );
  assert.throws(() =>
    calculateReportHours({
      section: 'regular',
      reportNumber: 1,
      hoursPerDay: [8, 8, 8, 8, 8, 8, 8, 8], // 8 entries
      approvedPreviousHours: 0,
      categories: regCats80,
    })
  );
  assert.throws(() =>
    calculateReportHours({
      section: 'regular',
      reportNumber: 1,
      hoursPerDay: Array(10).fill(-1),
      approvedPreviousHours: 0,
      categories: regCats80,
    })
  );
  assert.throws(() =>
    calculateReportHours({
      section: 'extension',
      reportNumber: 1,
      hoursPerDay: Array(10).fill(4),
      approvedPreviousHours: 0,
      categories: { ...extCats40, planning_hrs: -2 },
    })
  );
});
