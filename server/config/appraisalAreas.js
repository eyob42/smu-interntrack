// The exact 23 appraisal area columns from SDD Table 3.10. Single source of
// truth shared by db/migrate.js, the evaluation controller, and tests.
export const APPRAISAL_AREAS = [
  'area_01_appearance',
  'area_02_initiative_resourcefulness',
  'area_03_emotional_stability',
  'area_04_responsibility_dependability',
  'area_05_interpersonal_relations',
  'area_06_constructive_criticism',
  'area_07_attitude',
  'area_08_cooperativeness',
  'area_09_intellectual_flexibility',
  'area_10_creativity_innovation',
  'area_11_judgment',
  'area_12_ability_to_analyze_problems',
  'area_13_planning_organizing',
  'area_14_written_communication',
  'area_15_public_relations',
  'area_16_oral_communication',
  'area_17_leadership',
  'area_18_time_management',
  'area_19_knowledge_subject_matter',
  'area_20_precision_detail',
  'area_21_rules_regulations',
  'area_22_integrity_ethics',
  'area_23_overall_performance',
];

// Validates a ratings payload: every one of the 23 keys must be present, and
// each value must be exactly null (NA) or an integer in 1..5.
export function validateAppraisalRatings(ratings) {
  if (!ratings || typeof ratings !== 'object' || Array.isArray(ratings)) {
    return {
      valid: false,
      errors: ['ratings must be an object mapping all 23 area_* keys to 1..5 or null.'],
    };
  }
  const errors = [];
  for (const key of APPRAISAL_AREAS) {
    const value = ratings[key];
    if (value === undefined) {
      errors.push(`${key} is missing from ratings.`);
    } else if (value !== null) {
      if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) {
        errors.push(`${key} must be null or an integer between 1 and 5.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export default APPRAISAL_AREAS;
