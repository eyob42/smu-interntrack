// Single source of truth for internship-track hour math (no DB table).
// Section strings match students.section ENUM values.
export const TRACK_RULES = {
  regular: {
    dailyHours: 8,
    weeklyTarget: 40,
    biweeklyTarget: 80,
    cumulativeTargets: { 1: 80, 2: 160, 3: 240, 4: 320 },
    totalTarget: 320,
  },
  extension: {
    dailyHours: 4,
    weeklyTarget: 20,
    biweeklyTarget: 40,
    cumulativeTargets: { 1: 40, 2: 80, 3: 120, 4: 160 },
    totalTarget: 160,
  },
};

export const SECTIONS = Object.keys(TRACK_RULES);

export function trackRuleFor(section) {
  const rule = TRACK_RULES[section];
  if (!rule) {
    throw new Error(`Unknown internship section: ${section}`);
  }
  return rule;
}

export default TRACK_RULES;
