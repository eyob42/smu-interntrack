import { TRACK_RULES, trackRuleFor } from '../config/trackRules.js';

export const HOUR_CATEGORIES = [
  'observing_hrs',
  'planning_hrs',
  'assisting_hrs',
  'heading_hrs',
  'admin_hrs',
  'meeting_hrs',
  'misc_hrs',
];

const BALANCE_TOLERANCE = 0.001;
const DEVIATION_THRESHOLD_HOURS = 5;

function round1(value) {
  return Math.round(value * 10) / 10;
}

// Pure serialization helpers for the hours_per_day[10] snapshot stored on each
// report row, shared by the report controller and the unit tests.
export function serializeDailyHours(hoursPerDay) {
  if (!Array.isArray(hoursPerDay) || hoursPerDay.length !== 10) return null;
  return JSON.stringify(hoursPerDay.map((value) => round1(Number(value) || 0)));
}

export function deserializeDailyHours(json, h1, h2) {
  if (typeof json === 'string' && json.trim()) {
    try {
      const parsed = JSON.parse(json);
      if (Array.isArray(parsed) && parsed.length === 10) {
        return parsed.map((value) => round1(Number(value) || 0));
      }
    } catch {
      // fall through to the derived fallback below
    }
  }
  // Legacy rows saved before the snapshot column existed: distribute the
  // stored week totals evenly (remainder lands on the last day), which matches
  // the client fallback when no saved array is present.
  const week = (total) => {
    const per = round1(total / 5);
    return Array.from({ length: 5 }, (_, index) =>
      index === 4 ? round1(total - per * 4) : per
    );
  };
  return [...week(h1 || 0), ...week(h2 || 0)];
}


function round2(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

// Pure hour math for one biweekly report. Throws on bad input so HTTP layers
// can map the message to a 400; returns a plain result object otherwise.
//
// input: {
//   section: 'regular' | 'extension',
//   reportNumber: 1..4,
//   hoursPerDay: number[10] (5 days week 1, 5 days week 2),
//   approvedPreviousHours: number (default 0),
//   categories: { observing_hrs, planning_hrs, assisting_hrs, heading_hrs,
//                 admin_hrs, meeting_hrs, misc_hrs }
// }
export function calculateReportHours(input) {
  const { section, reportNumber, hoursPerDay, categories } = input ?? {};
  const approvedPreviousHours =
    input?.approvedPreviousHours === undefined || input?.approvedPreviousHours === null
      ? 0
      : input.approvedPreviousHours;

  const rule = trackRuleFor(section); // throws for unknown section

  if (!Number.isInteger(reportNumber) || reportNumber < 1 || reportNumber > 4) {
    throw new Error('report_number must be between 1 and 4.');
  }
  if (!isNonNegativeNumber(approvedPreviousHours)) {
    throw new Error('approvedPreviousHours must be a non-negative number.');
  }
  if (!Array.isArray(hoursPerDay) || hoursPerDay.length !== 10) {
    throw new Error('hours_per_day must contain exactly 10 non-negative numbers (2 weeks x 5 days).');
  }
  for (const day of hoursPerDay) {
    if (!isNonNegativeNumber(day)) {
      throw new Error('hours_per_day must contain exactly 10 non-negative numbers (2 weeks x 5 days).');
    }
  }

  const categoryValues = {};
  for (const key of HOUR_CATEGORIES) {
    const value = categories?.[key];
    if (!isNonNegativeNumber(value)) {
      throw new Error(`${key} must be a non-negative number.`);
    }
    categoryValues[key] = round2(value);
  }

  const h1 = round2(hoursPerDay.slice(0, 5).reduce((sum, day) => sum + day, 0));
  const h2 = round2(hoursPerDay.slice(5, 10).reduce((sum, day) => sum + day, 0));
  const reportTotal = round2(h1 + h2);
  const categoryTotal = round2(
    HOUR_CATEGORIES.reduce((sum, key) => sum + categoryValues[key], 0)
  );

  const isBalanced =
    Math.abs(categoryTotal - reportTotal) <= BALANCE_TOLERANCE;

  return {
    isBalanced,
    h1,
    h2,
    reportTotal,
    categoryTotal,
    projectedCumulative: round2(approvedPreviousHours + reportTotal),
    expectedCumulative: rule.cumulativeTargets[reportNumber],
    deviationWarning:
      Math.abs(reportTotal - rule.biweeklyTarget) > DEVIATION_THRESHOLD_HOURS,
    totalTarget: rule.totalTarget,
    section,
    dailyHours: rule.dailyHours,
    weeklyTarget: rule.weeklyTarget,
    biweeklyTarget: rule.biweeklyTarget,
    categories: categoryValues,
  };
}

export { TRACK_RULES };
